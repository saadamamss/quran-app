/**
 * Tasmee (recitation verification) session store.
 *
 * Flow: enable on the current page -> page words are masked -> start loads
 * the local ONNX model (first time only, in a dedicated worker), opens the
 * microphone and streams 16 kHz audio -> worker emits CTC tokens -> tokens are
 * aligned live to the page reference -> verified words are revealed with
 * ok / err / mutashabih verdicts -> stop flushes the audio and enters a final
 * review state.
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

function pendingResult(word) {
  return { state: 'pending', matched: false, partial: false, consumed: false, mut: !!word.mut }
}

function computeStats(results) {
  const stats = { ok: 0, err: 0, mutashabih: 0, pending: 0, total: results.length }
  for (const result of results) {
    if (result.state === 'ok') stats.ok++
    else if (result.state === 'err') stats.err++
    else if (result.state === 'mutashabih') stats.mutashabih++
    else stats.pending++
  }
  return stats
}

// Session-scoped mutable state (kept out of the reactive store).
let currentRef = null
let fullRef = null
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
      const aligned = alignObserved(currentRef, observedChars, { final: false })
      applyAlignment(store, aligned)
      break
    }

    case 'done': {
      if (!store.enabled || !currentRef) break
      if (store.phase !== 'finishing' && store.phase !== 'starting' && store.phase !== 'listening') {
        break
      }
      stopAudioCapture()
      const aligned = alignObserved(currentRef, observedChars, { final: true })
      applyAlignment(store, aligned)
      store.phase = 'review'
      store.error = null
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

function applyAlignment(store, aligned) {
  store.results = aligned.words.map((word) => ({
    state: word.state,
    matched: word.matched,
    partial: word.partial,
    consumed: word.consumed,
    mut: word.mut,
  }))
  store.stats = computeStats(store.results)
  store.observedChars = aligned.observedChars
  store.frontier = aligned.frontier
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
    stats: { ok: 0, err: 0, mutashabih: 0, pending: 0, total: 0 },
    observedChars: 0,
    frontier: 0,
    refChars: 0,
    // Start point chosen before the session starts (locked once it starts).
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
        const nextRef = buildPageReference(pageData)
        if (!nextRef.words.length) {
          throw new Error('لا توجد كلمات قابلة للتسميع في هذه الصفحة.')
        }

        const audio = useAudioStore()
        audio.stopAudio()
        quran.setSelectedAyahKey(null)
        stopAudioCapture()

        sessionSid++
        fullRef = nextRef
        currentRef = nextRef
        observedChars = ''
        this.page = page
        this.refChars = nextRef.refCodes.length
        this.frontier = 0
        this.observedChars = 0
        this.error = null
        this.results = nextRef.words.map(pendingResult)
        this.stats = computeStats(this.results)
        this.startWordIndex = 0
        this.startVerseKey = nextRef.words[0].verseKey
        this.startWordText = nextRef.words[0].text
        this.verseStarts = referenceVerseStarts(nextRef)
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
      } finally {
        enabling = null
      }
    },

    async start() {
      if (!this.enabled || !currentRef) return
      if (this.isBusy) return

      const quran = useQuranStore()
      const audio = useAudioStore()
      audio.stopAudio()
      quran.setSelectedAyahKey(null)
      stopAudioCapture()

      observedChars = ''
      sessionSid++
      const sid = sessionSid
      this.startLocked = true
      this.pickingStart = false

      this.results = currentRef.words.map(pendingResult)
      this.stats = computeStats(this.results)
      this.observedChars = 0
      this.frontier = 0
      this.error = null
      if (this.modelStatus !== 'ready') {
        this.modelProgress = { loaded: 0, total: 0 }
        this.modelStatus = 'loading'
      }
      // The worker replies `ready` as soon as the model is available (or
      // already loaded), then capture starts from beginCapture().
      this.phase = this.modelStatus === 'ready' ? 'starting' : 'loading-model'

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
      const word = fullRef.words[wordIndex]
      this.startWordIndex = wordIndex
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
      this.enabled = false
      this.page = null
      this.phase = 'idle'
      this.error = null
      this.results = []
      this.stats = { ok: 0, err: 0, mutashabih: 0, pending: 0, total: 0 }
      this.observedChars = 0
      this.frontier = 0
      this.refChars = 0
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
