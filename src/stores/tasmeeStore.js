/**
 * Tasmee (recitation verification) session store.
 *
 * Flow: enable on the current page -> page words are masked -> start loads
 * the local ONNX model (first time only, in a dedicated worker), opens the
 * microphone and streams 16 kHz audio -> worker emits CTC tokens -> tokens are
 * aligned live to the page reference -> verified words are revealed with
 * ok / err verdicts. Once the current page reaches its last word, the next
 * page's opening word is detected in the same stream and the page turns
 * automatically while the session continues -> stop flushes the audio and
 * enters a final review state.
 *
 * Everything runs locally: the mic audio only goes to the in-page worker and
 * inference uses local WASM/model files. The result is an approximate learning
 * aid, not an authoritative grade.
 */
import { defineStore } from 'pinia'
import TasmeeWorker from '@/services/tasmee/tasmeeWorker.js?worker'
import localPageService from '@/services/localPageService'
import {
  buildPageReference,
  sliceReference,
  referenceVerseStarts,
  alignObserved,
  detectNextPage,
  tokensToSkeletonChars,
} from '@/services/tasmee/aligner'
import { startAudioCapture, stopAudioCapture, describeCaptureError } from '@/services/tasmee/audioCapture'
import { useQuranStore } from './quranStore'
import { useAudioStore } from './audioStore'

const BASE_URL = import.meta.env.BASE_URL || '/'

const BUSY_PHASES = ['loading-model', 'compiling', 'starting', 'listening', 'finishing']

function absoluteUrl(path) {
  const base = BASE_URL.endsWith('/') ? BASE_URL : `${BASE_URL}/`
  return new URL(`${base}${path}`, window.location.origin).href
}

function pendingResult() {
  return { state: 'pending', matched: false, partial: false, consumed: false }
}

function computeStats(results) {
  const stats = { ok: 0, err: 0, pending: 0, total: results.length }
  for (const result of results) {
    if (result.state === 'ok') stats.ok++
    else if (result.state === 'err') stats.err++
    else stats.pending++
  }
  return stats
}

// Session-scoped mutable state (kept out of the reactive store).
let currentRef = null
let fullRef = null
let nextRef = null
let nextRefPage = null
let observedChars = ''
let sessionSid = 0
let worker = null
let enabling = null
let ownerStore = null

function ensureWorker(store) {
  if (worker) return worker
  ownerStore = store
  worker = new TasmeeWorker()
  worker.onmessage = (event) => handleWorkerMessage(event.data)
  worker.onerror = (event) => {
    if (!ownerStore) return
    stopAudioCapture()
    ownerStore.modelStatus = 'error'
    ownerStore.error = event?.message || 'حدث خطأ في محرك التسميع.'
    ownerStore.phase = 'error'
  }
  return worker
}

function handleWorkerMessage(message) {
  const store = ownerStore
  if (!store || !message) return
  if (message.sid !== undefined && message.sid !== sessionSid) {
    // Reply from an abandoned session (stopped / closed / restarted).
    return
  }

  switch (message.type) {
    case 'model-loading':
      store.modelStatus = 'loading'
      store.modelProgress = { loaded: 0, total: 0 }
      if (store.enabled) store.phase = 'loading-model'
      break

    case 'model-progress':
      store.modelProgress = {
        loaded: Number(message.loaded) || 0,
        total: Number(message.total) || 0,
      }
      break

    case 'model-compiling':
      store.modelStatus = 'compiling'
      if (store.enabled) store.phase = 'compiling'
      break

    case 'ready':
      store.modelStatus = 'ready'
      if (store.modelProgress.total) {
        store.modelProgress = {
          loaded: store.modelProgress.total,
          total: store.modelProgress.total,
        }
      }
      if (
        store.enabled &&
        ['loading-model', 'compiling', 'starting'].includes(store.phase)
      ) {
        beginCapture(store, message.sid)
      }
      break

    case 'tokens': {
      if (!store.enabled || !currentRef) break
      if (!['starting', 'listening', 'finishing'].includes(store.phase)) break
      const ids = message.tokens
      if (!Array.isArray(ids) || !ids.length) break
      observedChars += tokensToSkeletonChars(ids)
      alignLive(store)
      break
    }

    case 'done': {
      if (!store.enabled || !currentRef) break
      if (store.phase !== 'finishing' && store.phase !== 'starting' && store.phase !== 'listening') {
        break
      }
      stopAudioCapture()
      finishSession(store, message.sid)
      break
    }

    case 'error':
      stopAudioCapture()
      store.modelStatus = 'error'
      store.error = message.message || 'تعذر تشغيل محرك التسميع.'
      store.phase = 'error'
      break

    case 'reset-done':
      break

    default:
      break
  }
}

function applyActiveAlignment(store, aligned, ref) {
  const wordCount = ref.words.length
  store.results = aligned.words.slice(0, wordCount).map((word) => ({
    state: word.state,
    matched: word.matched,
    partial: word.partial,
    consumed: word.consumed,
  }))
  store.stats = computeStats(store.results)
  store.observedChars = aligned.observedChars
  store.frontier = Math.min(aligned.frontier, ref.refCodes.length)
}

function clampObservedIndex(index) {
  if (index === null || index === undefined) return null
  const n = Math.max(0, Math.min(observedChars.length, Math.floor(Number(index)) || 0))
  return Number.isFinite(n) ? n : null
}

/**
 * Try to detect that the recitation has moved into the next page. The
 * detector aligns the whole current page plus the next page's opening probe
 * against the observed stream, so repeated phrases inside the current page
 * cannot trigger it early.
 */
function detectAdvance(store) {
  if (!currentRef || !nextRef || nextRefPage !== store.page + 1) return null
  const detected = detectNextPage(nextRef, observedChars, {
    previousRef: currentRef,
    windowChars: 1400,
  })
  if (!detected.detected) return null
  const start = clampObservedIndex(detected.nextStart)
  if (start === null) return null
  return { ref: nextRef, page: nextRefPage, start }
}

/**
 * True once the live alignment has reached the last word of the reference.
 * The observed consonant stream is usually shorter than the reference (the
 * model elides or drops some consonants), so this is checked against the
 * alignment frontier rather than the raw observed length. Reaching the last
 * word's first consonant is enough: the next-page detector itself verifies
 * that the current page reference is crossed before the opening probe.
 */
function reachedLastWord(ref, aligned) {
  if (!ref || !ref.words.length) return false
  const lastStart = ref.wordCharStart[ref.words.length - 1]
  return aligned.frontier >= lastStart
}

/**
 * Align the live token stream to the active page. Once the current page is
 * fully consumed and the next page's opening word(s) are heard, switch to
 * that page immediately and keep aligning there in the same session.
 */
function alignLive(store) {
  if (!currentRef) return
  const aligned = alignObserved(currentRef, observedChars, { final: false })
  if (reachedLastWord(currentRef, aligned)) {
    const advance = detectAdvance(store)
    if (advance) {
      advanceToNextPage(
        store,
        advance.ref,
        advance.page,
        observedChars.slice(advance.start),
        false,
      )
      return
    }
  }
  applyActiveAlignment(store, aligned, currentRef)
}

/**
 * Switch the active tasmee page without ending the session. `tail` contains
 * the observed consonants from the new page onward; earlier pages are already
 * reflected in the page turn.
 */
function advanceToNextPage(store, ref, page, tail, final) {
  currentRef = ref
  observedChars = tail
  nextRef = null
  nextRefPage = null
  store.page = page
  store.activeWordOffset = 0
  store.refChars = currentRef.refCodes.length

  const aligned = alignObserved(currentRef, observedChars, { final })
  applyActiveAlignment(store, aligned, currentRef)

  const quran = useQuranStore()
  if (quran.currentPage !== page) {
    quran.setCurrentPage(page)
    quran.goToPage(page)
  }

  if (!final && page < 604) {
    prepareNextRef(store, page)
  }
}

async function prepareNextRef(store, page, { trigger = true } = {}) {
  if (!store.enabled || !currentRef || page >= 604) {
    nextRef = null
    nextRefPage = null
    return null
  }
  const targetPage = page + 1
  if (nextRef && nextRefPage === targetPage) return nextRef

  const requestSid = sessionSid
  nextRef = null
  nextRefPage = null
  try {
    const data = await localPageService.loadPage(targetPage)
    if (requestSid !== sessionSid || !store.enabled || store.page !== page) return null
    if (!data?.tasmee) return null
    const built = buildPageReference(data)
    if (!built.words.length) return null
    nextRef = built
    nextRefPage = targetPage
    if (trigger && ['starting', 'listening', 'finishing'].includes(store.phase)) {
      alignLive(store)
    }
    return built
  } catch {
    return null
  }
}

async function finishSession(store, sid) {
  if (sid !== sessionSid || !store.enabled || !currentRef) return
  if (!nextRef && store.page < 604) {
    await prepareNextRef(store, store.page, { trigger: false })
  }
  if (sid !== sessionSid || !store.enabled || !currentRef) return

  const aligned = alignObserved(currentRef, observedChars, { final: true })
  const advance = reachedLastWord(currentRef, aligned) ? detectAdvance(store) : null
  if (advance) {
    advanceToNextPage(
      store,
      advance.ref,
      advance.page,
      observedChars.slice(advance.start),
      true,
    )
  } else {
    applyActiveAlignment(store, aligned, currentRef)
  }

  if (sid !== sessionSid || !store.enabled) return
  store.phase = 'review'
  store.error = null
}
async function beginCapture(store, sid) {
  if (sid !== sessionSid || !store.enabled) return
  store.phase = 'starting'
  try {
    await startAudioCapture({
      onSamples: (samples) => {
        if (!worker || sid !== sessionSid || !store.enabled) return
        if (store.phase !== 'starting' && store.phase !== 'listening') return
        if (!samples || !samples.length) return
        const copy =
          samples.byteOffset === 0 && samples.byteLength === samples.buffer.byteLength
            ? samples
            : samples.slice()
        worker.postMessage({ type: 'audio', sid, samples: copy }, [copy.buffer])
      },
    })
    if (sid !== sessionSid || !store.enabled || store.phase !== 'starting') {
      // Cancelled while the audio graph was being set up.
      stopAudioCapture()
      return
    }
    store.phase = 'listening'
  } catch (err) {
    if (sid !== sessionSid) return
    stopAudioCapture()
    store.error = describeCaptureError(err)
    store.phase = 'error'
  }
}

export const useTasmeeStore = defineStore('tasmee', {
  state: () => ({
    enabled: false,
    page: null,
    // idle | loading-model | compiling | starting | listening | finishing | review | error
    phase: 'idle',
    // idle | loading | compiling | ready | error
    modelStatus: 'idle',
    modelProgress: { loaded: 0, total: 0 },
    error: null,
    results: [],
    stats: { ok: 0, err: 0, pending: 0, total: 0 },
    observedChars: 0,
    frontier: 0,
    refChars: 0,
    // Start point chosen before the session starts (locked once it starts).
    startPage: null,
    activeWordOffset: 0,
    startWordIndex: 0,
    startVerseKey: null,
    startWordText: '',
    verseStarts: [],
    startLocked: false,
    pickingStart: false,
  }),

  getters: {
    isBusy: (state) => BUSY_PHASES.includes(state.phase),
    isListening: (state) => state.phase === 'listening' || state.phase === 'starting',
    isReview: (state) => state.phase === 'review',
    isModelReady: (state) => state.modelStatus === 'ready',
    canChooseStart: (state) => state.enabled && !state.startLocked,
    modelPercent: (state) => {
      const { loaded, total } = state.modelProgress
      if (!total) return 0
      return Math.max(0, Math.min(100, Math.round((loaded / total) * 100)))
    },
  },

  actions: {
    async enable() {
      if (this.enabled) return
      if (enabling) return enabling

      const quran = useQuranStore()
      enabling = (async () => {
        const page = Number(quran.currentPage) || 1
        const pageData = await localPageService.loadPage(page)
        if (!pageData?.tasmee) {
          throw new Error('بيانات التسميع غير متوفرة لهذه الصفحة.')
        }
        const builtRef = buildPageReference(pageData)
        if (!builtRef.words.length) {
          throw new Error('لا توجد كلمات قابلة للتسميع في هذه الصفحة.')
        }

        const audio = useAudioStore()
        audio.stopAudio()
        quran.setSelectedAyahKey(null)
        stopAudioCapture()

        sessionSid++
        fullRef = builtRef
        currentRef = builtRef
        nextRef = null
        nextRefPage = null
        observedChars = ''
        this.page = page
        this.startPage = page
        this.activeWordOffset = 0
        this.refChars = builtRef.refCodes.length
        this.frontier = 0
        this.observedChars = 0
        this.error = null
        this.results = builtRef.words.map(pendingResult)
        this.stats = computeStats(this.results)
        this.startWordIndex = 0
        this.startVerseKey = builtRef.words[0].verseKey
        this.startWordText = builtRef.words[0].text
        this.verseStarts = referenceVerseStarts(builtRef)
        this.startLocked = false
        this.pickingStart = false
        this.phase = 'idle'
        this.enabled = true
      })()

      try {
        await enabling
      } catch (err) {
        this.error = err?.message || 'تعذر تفعيل وضع التسميع.'
        this.phase = 'error'
        this.enabled = false
        currentRef = null
        fullRef = null
        nextRef = null
        nextRefPage = null
        this.startPage = null
        this.activeWordOffset = 0
      } finally {
        enabling = null
      }
    },

    async start() {
      if (!this.enabled || !fullRef) return
      if (this.isBusy) return

      const quran = useQuranStore()
      const audio = useAudioStore()
      audio.stopAudio()
      quran.setSelectedAyahKey(null)
      stopAudioCapture()

      observedChars = ''
      sessionSid++
      const sid = sessionSid
      nextRef = null
      nextRefPage = null

      // Restarting always goes back to the locked starting page/word, even
      // if the previous attempt auto-advanced through pages.
      const startPage = this.startPage ?? this.page
      const pageRef = sliceReference(fullRef, this.startWordIndex)
      currentRef = pageRef
      this.page = startPage
      this.activeWordOffset = this.startWordIndex
      this.startLocked = true
      this.pickingStart = false

      this.results = pageRef.words.map(pendingResult)
      this.stats = computeStats(this.results)
      this.observedChars = 0
      this.frontier = 0
      this.refChars = pageRef.refCodes.length
      this.error = null
      if (this.modelStatus !== 'ready') {
        this.modelProgress = { loaded: 0, total: 0 }
        this.modelStatus = 'loading'
      }
      // The worker replies `ready` as soon as the model is available (or
      // already loaded), then capture starts from beginCapture().
      this.phase = this.modelStatus === 'ready' ? 'starting' : 'loading-model'
      if (quran.currentPage !== startPage) {
        quran.setCurrentPage(startPage)
        quran.goToPage(startPage)
      }
      prepareNextRef(this, startPage)

      const w = ensureWorker(this)
      w.postMessage({
        type: 'init',
        sid,
        modelUrl: absoluteUrl('models/quran_phoneme_zipformer.onnx'),
        wasmBase: absoluteUrl('models/ort/'),
      })
    },

    stop() {
      if (!this.enabled) return
      if (this.phase === 'loading-model' || this.phase === 'compiling') {
        this.disable()
        return
      }
      if (this.phase !== 'listening' && this.phase !== 'starting') return
      this.phase = 'finishing'
      stopAudioCapture()
      if (worker) worker.postMessage({ type: 'end', sid: sessionSid })
    },

    restart() {
      if (!this.enabled) return
      this.start()
    },

    setStartWord(index) {
      if (!this.enabled || this.startLocked || !fullRef) return
      const wordIndex = Math.floor(Number(index))
      if (!Number.isFinite(wordIndex) || wordIndex < 0 || wordIndex >= fullRef.words.length) return
      currentRef = sliceReference(fullRef, wordIndex)
      observedChars = ''
      nextRef = null
      nextRefPage = null
      const word = fullRef.words[wordIndex]
      this.startWordIndex = wordIndex
      this.activeWordOffset = wordIndex
      this.startVerseKey = word.verseKey
      this.startWordText = word.text
      this.pickingStart = false
      this.error = null
      this.phase = 'idle'
      this.refChars = currentRef.refCodes.length
      this.frontier = 0
      this.observedChars = 0
      this.results = currentRef.words.map(pendingResult)
      this.stats = computeStats(this.results)
    },

    setStartVerse(verseKey) {
      if (!this.enabled || this.startLocked) return
      const option = this.verseStarts.find((item) => item.key === verseKey)
      if (option) this.setStartWord(option.wordIndex)
    },

    toggleStartPicking() {
      if (!this.enabled || this.startLocked) return
      this.pickingStart = !this.pickingStart
    },

    disable() {
      stopAudioCapture()
      sessionSid++
      if (worker) {
        worker.postMessage({ type: 'reset', sid: sessionSid })
      }
      observedChars = ''
      currentRef = null
      fullRef = null
      nextRef = null
      nextRefPage = null
      this.enabled = false
      this.page = null
      this.phase = 'idle'
      this.error = null
      this.results = []
      this.stats = { ok: 0, err: 0, pending: 0, total: 0 }
      this.observedChars = 0
      this.frontier = 0
      this.refChars = 0
      this.startPage = null
      this.activeWordOffset = 0
      this.startWordIndex = 0
      this.startVerseKey = null
      this.startWordText = ''
      this.verseStarts = []
      this.startLocked = false
      this.pickingStart = false
      if (this.modelStatus !== 'ready') {
        this.modelStatus = 'idle'
        this.modelProgress = { loaded: 0, total: 0 }
      }
    },

    async toggle() {
      if (this.enabled) this.disable()
      else await this.enable()
    },
  },
})

if (import.meta.hot) {
  import.meta.hot.dispose(() => {
    try {
      worker?.terminate()
    } catch {
      // ignore
    }
    worker = null
  })
}
