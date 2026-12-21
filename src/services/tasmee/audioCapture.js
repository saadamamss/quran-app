/**
 * Microphone capture for tasmee.
 *
 * Prefers a 16 kHz AudioContext + AudioWorklet (fixed 2048-sample chunks).
 * Falls back to ScriptProcessorNode, to the device sample rate with streaming
 * resampling (Firefox refuses to connect a MediaStreamSource to an
 * AudioContext with a different sample rate), and back to a 16 kHz context
 * where possible. Audio never leaves the device: chunks are only posted to
 * the local inference worker.
 */
import { StreamResampler } from './resampler'

const BASE_URL = import.meta.env.BASE_URL || '/'

function absoluteUrl(path) {
  const base = BASE_URL.endsWith('/') ? BASE_URL : `${BASE_URL}/`
  return new URL(`${base}${path}`, window.location.origin).href
}

const WORKLET_URL = absoluteUrl('tasmee/worklet.js')

let activeCapture = null

/**
 * Stop the active capture (idempotent). Safe to call when none is active.
 */
export function stopAudioCapture() {
  if (activeCapture) activeCapture.stop()
}

/**
 * Start microphone capture.
 * @param {{ onSamples: (samples: Float32Array) => void }} options
 * @returns {Promise<{ sampleRate: number, stop: () => void }>}
 */
export async function startAudioCapture({ onSamples }) {
  stopAudioCapture()
  if (!navigator.mediaDevices?.getUserMedia) {
    const err = new Error('unsupported')
    err.code = 'unsupported'
    throw err
  }

  const stream = await navigator.mediaDevices.getUserMedia({
    audio: {
      channelCount: 1,
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: false,
    },
    video: false,
  })

  let stopped = false

  // Build one capture graph around a fresh AudioContext. Throws if the
  // context/sample rate cannot host the microphone stream.
  const buildGraph = async (contextOptions) => {
    const ctx = new AudioContext(contextOptions)
    let source = null
    let sink = null
    let node = null
    let workletNode = null
    let processorNode = null
    let attemptStopped = false
    const resampler = ctx.sampleRate === 16000 ? null : new StreamResampler(ctx.sampleRate, 16000)

    const send = (input) => {
      if (stopped || attemptStopped) return
      const samples = resampler ? resampler.process(input) : input
      if (samples.length) onSamples(samples)
    }

    const cleanup = async () => {
      attemptStopped = true
      try {
        if (workletNode) workletNode.port.onmessage = null
      } catch {
        // ignore
      }
      try {
        if (processorNode) processorNode.onaudioprocess = null
      } catch {
        // ignore
      }
      try {
        source?.disconnect()
      } catch {
        // ignore
      }
      try {
        node?.disconnect()
      } catch {
        // ignore
      }
      try {
        sink?.disconnect()
      } catch {
        // ignore
      }
      try {
        await ctx.close()
      } catch {
        // ignore
      }
    }

    try {
      sink = ctx.createGain()
      sink.gain.value = 0
      sink.connect(ctx.destination)
      source = ctx.createMediaStreamSource(stream)

      try {
        if (ctx.audioWorklet?.addModule) {
          await ctx.audioWorklet.addModule(WORKLET_URL)
          if (attemptStopped) throw new Error('aborted')
          workletNode = new AudioWorkletNode(ctx, 'tasmee-capture', {
            numberOfInputs: 1,
            numberOfOutputs: 1,
            outputChannelCount: [1],
            channelCount: 1,
            channelCountMode: 'explicit',
          })
          workletNode.port.onmessage = (event) => {
            const data = event.data
            if (data instanceof Float32Array) send(data)
          }
          source.connect(workletNode)
          workletNode.connect(sink)
          node = workletNode
        }
      } catch {
        try {
          workletNode?.disconnect()
        } catch {
          // ignore
        }
        workletNode = null
        node = null
      }

      if (!node) {
        processorNode = ctx.createScriptProcessor(2048, 1, 1)
        processorNode.onaudioprocess = (event) => {
          if (stopped || attemptStopped) return
          const input = event.inputBuffer
          const channels = input.numberOfChannels
          const len = input.length
          const mono = new Float32Array(len)
          if (channels === 1) {
            mono.set(input.getChannelData(0))
          } else {
            for (let c = 0; c < channels; c++) {
              const data = input.getChannelData(c)
              for (let i = 0; i < len; i++) mono[i] += data[i] / channels
            }
          }
          send(mono)
        }
        source.connect(processorNode)
        processorNode.connect(sink)
        node = processorNode
      }

      if (ctx.state === 'suspended') {
        try {
          await ctx.resume()
        } catch {
          // Some browsers resume on first sample; capture may still work.
        }
      }
    } catch (err) {
      await cleanup()
      throw err
    }

    return {
      ctx,
      node,
      workletNode,
      processorNode,
      cleanup,
    }
  }

  let graph = null
  try {
    try {
      graph = await buildGraph({ sampleRate: 16000, latencyHint: 'interactive' })
    } catch (err) {
      if (err?.name !== 'NotSupportedError' && err?.name !== 'InvalidStateError') throw err
      // Firefox (and some other engines) reject a MediaStreamSource whose
      // sample rate differs from the AudioContext. Use the device rate and
      // resample to 16 kHz in the stream pipeline instead.
      graph = await buildGraph({ latencyHint: 'interactive' })
    }
  } catch (err) {
    for (const track of stream.getTracks()) {
      try {
        track.stop()
      } catch {
        // ignore
      }
    }
    throw err
  }

  const handle = {
    sampleRate: graph.ctx.sampleRate,
    stop() {
      if (stopped) return
      stopped = true
      graph.cleanup()
      for (const track of stream.getTracks()) {
        try {
          track.stop()
        } catch {
          // ignore
        }
      }
      if (activeCapture === handle) activeCapture = null
    },
  }

  activeCapture = handle
  return handle
}

/** Map a capture error into a short Arabic user message. */
export function describeCaptureError(err) {
  const name = err?.name || ''
  if (err?.code === 'unsupported') {
    return 'هذا المتصفح لا يدعم التقاط الميكروفون.'
  }
  if (name === 'NotAllowedError' || name === 'SecurityError') {
    return 'تم رفض الوصول إلى الميكروفون. اسمح للموقع باستخدام الميكروفون ثم أعد المحاولة.'
  }
  if (name === 'NotFoundError' || name === 'OverconstrainedError') {
    return 'لم يُعثر على ميكروفون متاح. تحقق من توصيله ثم أعد المحاولة.'
  }
  if (name === 'NotReadableError' || name === 'AbortError') {
    return 'تعذر تشغيل الميكروفون (قد يكون مستخدمًا في تطبيق آخر).'
  }
  return 'تعذر بدء الاستماع إلى الميكروفون.'
}
