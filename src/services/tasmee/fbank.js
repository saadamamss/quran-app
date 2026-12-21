/**
 * Streaming Kaldi-compatible filterbank features (80-dim, 16 kHz mono).
 *
 * Exact JS port of the verified offline `jsfbank_test.mjs`, with incremental
 * frame emission for live microphone audio. Parameters match
 * kaldi-native-fbank used to train the Quran phoneme model:
 *   frame 25 ms / shift 10 ms, povey window, preemph 0.97, remove DC,
 *   round-to-power-of-two FFT (512), 80 mel bins, 20 Hz .. Nyquist-400 Hz.
 *
 * `snip_edges=false` (the reference feature files used by the model).
 */
export const SAMPLE_RATE = 16000
export const NUM_BINS = 80
const FRAME_LENGTH = 400
const FRAME_SHIFT = 160
const FFT_SIZE = 512
const LOW_FREQ = 20
const HIGH_FREQ = -400
const NYQUIST = SAMPLE_RATE / 2
const highFreq = HIGH_FREQ > 0 ? HIGH_FREQ : NYQUIST + HIGH_FREQ
const PREEMPH = 0.97
const LOG_FLOOR = 1.1920928955078125e-7

// Povey window.
const WINDOW = new Float64Array(FRAME_LENGTH)
{
  const a = (2 * Math.PI) / (FRAME_LENGTH - 1)
  for (let i = 0; i < FRAME_LENGTH; i++) {
    WINDOW[i] = Math.pow(0.5 - 0.5 * Math.cos(a * i), 0.85)
  }
}

// Mel filterbank (same triangle construction as Kaldi).
const melScale = (f) => 1127.0 * Math.log(1.0 + f / 700.0)
const FFT_BIN_WIDTH = SAMPLE_RATE / FFT_SIZE
const MEL_LOW = melScale(LOW_FREQ)
const MEL_HIGH = melScale(highFreq)
const MEL_DELTA = (MEL_HIGH - MEL_LOW) / (NUM_BINS + 1)
const MEL_BINS = []
for (let b = 0; b < NUM_BINS; b++) {
  const left = MEL_LOW + b * MEL_DELTA
  const center = MEL_LOW + (b + 1) * MEL_DELTA
  const right = MEL_LOW + (b + 2) * MEL_DELTA
  const weights = new Float64Array(256)
  let first = -1
  let last = -1
  for (let i = 0; i < 256; i++) {
    const mel = melScale(FFT_BIN_WIDTH * i)
    if (mel > left && mel < right) {
      weights[i] = mel <= center ? (mel - left) / (center - left) : (right - mel) / (right - center)
      if (first < 0) first = i
      last = i
    }
  }
  if (first < 0) MEL_BINS.push({ first: 0, weights: new Float64Array(0) })
  else MEL_BINS.push({ first, weights: weights.slice(first, last + 1) })
}

/** In-place radix-2 complex FFT. */
function fft(re, im) {
  const n = re.length
  let j = 0
  for (let i = 0; i < n; i++) {
    if (i < j) {
      let t = re[i]
      re[i] = re[j]
      re[j] = t
      t = im[i]
      im[i] = im[j]
      im[j] = t
    }
    let m = n >> 1
    while (m >= 1 && j >= m) {
      j -= m
      m >>= 1
    }
    j += m
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len
    const wlenRe = Math.cos(ang)
    const wlenIm = Math.sin(ang)
    for (let i = 0; i < n; i += len) {
      let wr = 1
      let wi = 0
      for (let k = 0; k < len / 2; k++) {
        const uRe = re[i + k]
        const uIm = im[i + k]
        const vRe = re[i + k + len / 2] * wr - im[i + k + len / 2] * wi
        const vIm = re[i + k + len / 2] * wi + im[i + k + len / 2] * wr
        re[i + k] = uRe + vRe
        im[i + k] = uIm + vIm
        re[i + k + len / 2] = uRe - vRe
        im[i + k + len / 2] = uIm - vIm
        const nwr = wr * wlenRe - wi * wlenIm
        wi = wr * wlenIm + wi * wlenRe
        wr = nwr
      }
    }
  }
}

export class StreamingFbank {
  constructor() {
    this.samples = new Float32Array(16000)
    this.length = 0
    this.frames = []
    this.finished = false
    this.frameRe = new Float64Array(FFT_SIZE)
    this.frameIm = new Float64Array(FFT_SIZE)
    this.frameBuf = new Float64Array(FFT_SIZE)
    this.power = new Float64Array(256)
  }

  reset() {
    this.length = 0
    this.frames = []
    this.finished = false
  }

  accept(block) {
    if (this.finished) throw new Error('fbank already finished')
    if (this.length + block.length > this.samples.length) {
      let cap = this.samples.length
      while (cap < this.length + block.length) cap *= 2
      const next = new Float32Array(cap)
      next.set(this.samples.subarray(0, this.length))
      this.samples = next
    }
    this.samples.set(block, this.length)
    this.length += block.length
    this.#computeReady()
  }

  /** Number of feature frames emitted so far. */
  get numFrames() {
    return this.frames.length
  }

  /** Total frames after finalization (Kaldi snip_edges=false formula). */
  get totalFrames() {
    return Math.floor((this.length + FRAME_SHIFT / 2) / FRAME_SHIFT)
  }

  finish() {
    this.finished = true
    this.#computeReady()
    return this.frames.length
  }

  #computeReady() {
    const total = this.totalFrames
    let ready
    if (this.finished) ready = total
    else {
      // Frame f spans samples [f*160-120, f*160+279]; require its last sample.
      const minSamples = FRAME_LENGTH / 2 + FRAME_SHIFT / 2
      ready =
        this.length >= minSamples
          ? Math.floor((this.length - minSamples) / FRAME_SHIFT) + 1
          : 0
      if (ready > total) ready = total
    }
    while (this.frames.length < ready) {
      this.frames.push(this.#computeFrame(this.frames.length))
    }
  }

  #sampleAt(index) {
    const n = this.length
    if (n === 0) return 0
    let idx = index
    // Reflect padding, matching Kaldi's snip_edges=false behavior.
    let guard = 0
    while (idx < 0 || idx >= n) {
      if (idx < 0) idx = -idx - 1
      else idx = 2 * n - 1 - idx
      if (++guard > 8) return 0
    }
    return this.samples[idx]
  }

  #computeFrame(frame) {
    const start = FRAME_SHIFT * frame + FRAME_SHIFT / 2 - FRAME_LENGTH / 2
    const buf = this.frameBuf
    for (let s = 0; s < FRAME_LENGTH; s++) buf[s] = this.#sampleAt(start + s)
    for (let s = FRAME_LENGTH; s < FFT_SIZE; s++) buf[s] = 0

    let sum = 0
    for (let i = 0; i < FRAME_LENGTH; i++) sum += buf[i]
    const mean = sum / FRAME_LENGTH
    for (let i = 0; i < FRAME_LENGTH; i++) buf[i] -= mean
    for (let i = FRAME_LENGTH - 1; i > 0; i--) buf[i] -= PREEMPH * buf[i - 1]
    buf[0] -= PREEMPH * buf[0]

    const re = this.frameRe
    const im = this.frameIm
    for (let i = 0; i < FFT_SIZE; i++) {
      re[i] = i < FRAME_LENGTH ? buf[i] * WINDOW[i] : 0
      im[i] = 0
    }
    fft(re, im)

    const pw = this.power
    pw[0] = re[0] * re[0]
    for (let i = 1; i < 256; i++) pw[i] = re[i] * re[i] + im[i] * im[i]

    const out = new Float32Array(NUM_BINS)
    for (let b = 0; b < NUM_BINS; b++) {
      const { first, weights } = MEL_BINS[b]
      let energy = 0
      for (let k = 0; k < weights.length; k++) energy += weights[k] * pw[first + k]
      out[b] = Math.log(Math.max(energy, LOG_FLOOR))
    }
    return out
  }

  /** Flat Float32Array of frames [from, frames.length). */
  framesFrom(from) {
    const count = this.frames.length - from
    if (count <= 0) return new Float32Array(0)
    const out = new Float32Array(count * NUM_BINS)
    for (let i = 0; i < count; i++) out.set(this.frames[from + i], i * NUM_BINS)
    return out
  }
}

export default StreamingFbank
