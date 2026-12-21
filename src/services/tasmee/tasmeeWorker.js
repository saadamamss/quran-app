/**
 * Tasmee inference worker.
 *
 * Pipeline: 16 kHz mono Float32 audio -> streaming Kaldi fbank (80 dim)
 * -> quran-phoneme-zipformer ONNX (WASM, 61-frame chunks, 48-frame shift)
 * -> greedy CTC token ids. The main thread aligns the token stream to the
 * page reference and updates word verdicts.
 *
 * Model assets are served locally from /models; the ONNX WASM runtime files
 * come from /models/ort (never a CDN), so inference works offline once cached.
 *
 * All work is serialized through a single job queue. Every job carries a
 * session id (`sid`); jobs and replies from superseded sessions are ignored so
 * stopping / restarting mid-inference can never leak stale tokens into the
 * new session.
 */
import * as ort from 'onnxruntime-web/wasm'
import { StreamingFbank, NUM_BINS } from './fbank.js'
import modelIo from './modelIo.json'

const CHUNK_FRAMES = modelIo.chunkFrames || 61
const CHUNK_SHIFT = modelIo.chunkShift || 48
const FEATURE_DIM = modelIo.featureDim || NUM_BINS
const BLANK_ID = modelIo.blankId ?? 250
const VOCAB_SIZE = modelIo.vocabSize || 251
const FEATURE_INPUT = modelIo.featureInput || 'x'
const LOG_PROB_OUTPUT = modelIo.logProbOutput || 'log_probs'

let session = null
let stateData = null
let fbank = null
let frameBuffer = new Float32Array(0)
// Number of 80-dim feature frames currently held in frameBuffer (which is
// stored flat: frame i occupies [i * FEATURE_DIM, (i + 1) * FEATURE_DIM)).
let frameBufferFrames = 0
let frameStart = 0
let lastFrameTaken = 0
let prevArgmax = -1
let activeSid = 0
let running = false
const queue = []

function post(message) {
  self.postMessage(message)
}

// Large tasmee assets (model + ORT runtime) are cached explicitly with the
// Cache API from this worker. A dedicated worker request is not always
// controlled by the service worker (and on a first visit the SW may not be
// controlling yet), so relying on Workbox alone could leave the model out of
// the cache and break offline tasmee. The same cache name is shared with the
// Workbox runtime route.
const ASSET_CACHE = 'tasmee-model'

async function openAssetCache() {
  try {
    if (typeof caches !== 'undefined') return await caches.open(ASSET_CACHE)
  } catch {
    // Cache API unavailable (private mode / insecure context): network only.
  }
  return null
}

async function fetchCachedBytes(url, cache, onProgress) {
  if (cache) {
    try {
      const hit = await cache.match(url)
      if (hit && hit.ok) {
        const bytes = new Uint8Array(await hit.arrayBuffer())
        if (onProgress) onProgress(bytes.length, bytes.length)
        return bytes
      }
    } catch {
      // Fall through to the network.
    }
  }

  const response = await fetch(url)
  if (!response.ok) throw new Error(`تعذر تحميل الملف المطلوب (HTTP ${response.status})`)
  const total = Number(response.headers.get('content-length')) || 0
  let bytes
  if (!response.body) {
    bytes = new Uint8Array(await response.arrayBuffer())
    if (onProgress) onProgress(bytes.length, total || bytes.length)
  } else {
    const reader = response.body.getReader()
    const chunks = []
    let loaded = 0
    let lastReport = 0
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      chunks.push(value)
      loaded += value.length
      const now = performance.now()
      if (onProgress && now - lastReport > 120) {
        lastReport = now
        onProgress(loaded, total)
      }
    }
    bytes = new Uint8Array(loaded)
    let offset = 0
    for (const chunk of chunks) {
      bytes.set(chunk, offset)
      offset += chunk.length
    }
    if (onProgress) onProgress(loaded, total || loaded)
  }

  if (cache) {
    try {
      await cache.put(
        url,
        new Response(bytes, {
          status: 200,
          headers: {
            'content-type': 'application/octet-stream',
            'content-length': String(bytes.length),
          },
        }),
      )
    } catch {
      // Best effort: the in-memory bytes still work for this session.
    }
  }
  return bytes
}

function makeStateData() {
  const data = new Map()
  for (const state of modelIo.states) {
    const length = state.shape.reduce((a, b) => a * b, 1)
    data.set(
      state.input,
      state.dtype === 'int64' ? new BigInt64Array(length) : new Float32Array(length),
    )
  }
  return data
}

function resetDecoder() {
  fbank = new StreamingFbank()
  frameBuffer = new Float32Array(0)
  frameBufferFrames = 0
  frameStart = 0
  lastFrameTaken = 0
  prevArgmax = -1
  stateData = makeStateData()
}

async function handleInit(job) {
  const { sid } = job
  activeSid = sid
  if (session) {
    resetDecoder()
    post({ type: 'ready', sid, cached: true })
    return
  }
  const runtimeBlobUrls = []
  try {
    ort.env.wasm.numThreads = 1
    ort.env.wasm.proxy = false
    const cache = await openAssetCache()
    post({ type: 'model-loading', sid })
    const modelBytes = await fetchCachedBytes(job.modelUrl, cache, (loaded, total) => {
      post({ type: 'model-progress', sid, loaded, total })
    })
    post({ type: 'model-compiling', sid })

    // Load the local ORT runtime through our cache, then hand ORT blob URLs
    // for both runtime files. That avoids any network fetch from inside ORT
    // (including nested workers) and works offline. (Passing wasmBinary
    // directly to onnxruntime-web 1.22 as a typed array stalls init in
    // Firefox, so blob URLs are the reliable path.)
    const base = job.wasmBase || new URL('./', job.modelUrl).href
    const mjsBytes = await fetchCachedBytes(`${base}ort-wasm-simd-threaded.mjs`, cache)
    const wasmBytes = await fetchCachedBytes(`${base}ort-wasm-simd-threaded.wasm`, cache)
    const mjsUrl = URL.createObjectURL(new Blob([mjsBytes], { type: 'text/javascript' }))
    const wasmUrl = URL.createObjectURL(new Blob([wasmBytes], { type: 'application/wasm' }))
    runtimeBlobUrls.push(mjsUrl, wasmUrl)
    ort.env.wasm.wasmPaths = { mjs: mjsUrl, wasm: wasmUrl }

    session = await ort.InferenceSession.create(modelBytes, {
      executionProviders: ['wasm'],
      graphOptimizationLevel: 'all',
    })
    resetDecoder()
    post({ type: 'ready', sid, cached: false })
  } catch (err) {
    session = null
    post({ type: 'error', sid, message: err?.message || String(err) })
  } finally {
    for (const url of runtimeBlobUrls) {
      try {
        URL.revokeObjectURL(url)
      } catch {
        // ignore
      }
    }
  }
}

function appendFrames(frames) {
  // `frames` is a flat Float32Array of whole frames (length % FEATURE_DIM === 0).
  const addedFrames = Math.floor(frames.length / FEATURE_DIM)
  if (!addedFrames) return
  const neededFloats = (frameBufferFrames + addedFrames) * FEATURE_DIM
  if (neededFloats > frameBuffer.length) {
    let cap = Math.max(CHUNK_FRAMES * 4, Math.floor(frameBuffer.length / FEATURE_DIM))
    while (cap < frameBufferFrames + addedFrames) cap *= 2
    const next = new Float32Array(cap * FEATURE_DIM)
    next.set(frameBuffer.subarray(0, frameBufferFrames * FEATURE_DIM))
    frameBuffer = next
  }
  frameBuffer.set(frames.subarray(0, addedFrames * FEATURE_DIM), frameBufferFrames * FEATURE_DIM)
  frameBufferFrames += addedFrames
}

function appendNewFrames() {
  if (!fbank) return
  if (fbank.numFrames > lastFrameTaken) {
    appendFrames(fbank.framesFrom(lastFrameTaken))
    lastFrameTaken = fbank.numFrames
  }
}

function consumeFrames(count) {
  if (count >= frameBufferFrames) {
    frameBufferFrames = 0
    return
  }
  frameBuffer.copyWithin(
    0,
    count * FEATURE_DIM,
    frameBufferFrames * FEATURE_DIM,
  )
  frameBufferFrames -= count
}

async function runChunk(allowPartial, sid) {
  if (!session || !fbank) return
  if (!allowPartial && frameBufferFrames < CHUNK_FRAMES) return

  const chunk = new Float32Array(CHUNK_FRAMES * FEATURE_DIM)
  const copyFrames = Math.min(CHUNK_FRAMES, frameBufferFrames)
  chunk.set(frameBuffer.subarray(0, copyFrames * FEATURE_DIM))
  // Remaining frames stay zero-padded (only at the end of audio).

  const feeds = {
    [FEATURE_INPUT]: new ort.Tensor('float32', chunk, [1, CHUNK_FRAMES, FEATURE_DIM]),
  }
  for (const state of modelIo.states) {
    feeds[state.input] = new ort.Tensor(state.dtype, stateData.get(state.input), state.shape)
  }
  const results = await session.run(feeds)
  for (const state of modelIo.states) {
    stateData.set(state.input, results[state.output].data)
  }

  const logProbs = results[LOG_PROB_OUTPUT].data
  const outFrames = Math.floor(logProbs.length / VOCAB_SIZE)
  const emitted = []
  for (let f = 0; f < outFrames; f++) {
    let best = 0
    let bestValue = logProbs[f * VOCAB_SIZE]
    for (let k = 1; k < VOCAB_SIZE; k++) {
      const value = logProbs[f * VOCAB_SIZE + k]
      if (value > bestValue) {
        bestValue = value
        best = k
      }
    }
    if (best !== prevArgmax && best !== BLANK_ID) emitted.push(best)
    prevArgmax = best
  }
  if (emitted.length && sid === activeSid) post({ type: 'tokens', sid, tokens: emitted })

  // Advance by the chunk shift; keep the overlapping frames for the next chunk.
  consumeFrames(CHUNK_SHIFT)
  frameStart += CHUNK_SHIFT
}

async function handleJob(job) {
  if (job.type === 'init') {
    await handleInit(job)
    return
  }
  if (job.type === 'reset') {
    activeSid = job.sid
    if (!session) {
      fbank = null
    } else {
      resetDecoder()
    }
    post({ type: 'reset-done', sid: job.sid })
    return
  }
  if (job.sid !== activeSid) return
  if (!session) return

  if (job.type === 'audio') {
    if (!fbank) return
    fbank.accept(job.samples)
    appendNewFrames()
    while (frameBufferFrames >= CHUNK_FRAMES) {
      await runChunk(false, job.sid)
    }
  } else if (job.type === 'end') {
    if (!fbank) return
    fbank.finish()
    appendNewFrames()
    while (frameStart < fbank.numFrames) {
      await runChunk(true, job.sid)
    }
    post({ type: 'done', sid: job.sid, frames: fbank.numFrames })
  }
}

async function pump() {
  if (running) return
  running = true
  try {
    while (queue.length) {
      const job = queue.shift()
      await handleJob(job)
    }
  } catch (err) {
    post({ type: 'error', sid: activeSid, message: err?.message || String(err) })
  } finally {
    running = false
  }
}

self.onmessage = (event) => {
  const message = event.data
  if (!message || !message.type) return
  if (message.type === 'init') {
    queue.push(message)
  } else if (message.type === 'audio') {
    if (!session) return
    queue.push(message)
  } else if (message.type === 'end' || message.type === 'reset') {
    queue.push(message)
  } else {
    return
  }
  pump()
}
