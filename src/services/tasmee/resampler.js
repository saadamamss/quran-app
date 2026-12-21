/**
 * Streaming linear-interpolation resampler used when microphone capture runs
 * at the device sample rate instead of 16 kHz.
 *
 * It maps output sample k to the global input position `k * inputRate /
 * outputRate`. Fractional positions interpolate between the two neighbouring
 * input samples. The first sample of the next block is always available before
 * a sample near a block boundary is emitted (the block ends at the last whole
 * sample position), so there are no clamped/glitched samples at chunk edges
 * and the result is independent of how the input is split into blocks.
 */
export class StreamResampler {
  constructor(inputRate, outputRate = 16000) {
    if (!(inputRate > 0) || !(outputRate > 0)) {
      throw new Error('sample rates must be positive')
    }
    this.ratio = inputRate / outputRate
    // Global input index of input[0] in the current block.
    this.base = 0
    // Global input position of the next output sample.
    this.next = 0
    // Last sample of the previous block, used for interpolation across blocks.
    this.prev = 0
  }

  /**
   * Feed one block of mono input samples.
   * @param {Float32Array} input
   * @returns {Float32Array} output samples whose exact position lies in this block
   */
  process(input) {
    const L = input.length
    if (!L) return new Float32Array(0)

    const r = this.ratio
    const base = this.base
    const last = base + L - 1
    let t = this.next
    // Number of output positions inside a block of L input samples is at most
    // ceil(L / r) + 1 (including a possible boundary sample).
    const out = new Float32Array(Math.ceil(L / r) + 2)
    let k = 0

    while (t <= last) {
      const i = Math.floor(t)
      const frac = t - i
      const local = i - base
      let s
      if (frac === 0) {
        s = local < 0 ? this.prev : input[local]
      } else {
        // Since t <= last and frac > 0, floor(t) <= last - 1, so input[local + 1]
        // is always inside this block (or input[0] when local === -1).
        const s0 = local < 0 ? this.prev : input[local]
        const s1 = input[local + 1]
        s = s0 + (s1 - s0) * frac
      }
      out[k++] = s
      t += r
    }

    this.next = t
    this.base = base + L
    this.prev = input[L - 1]
    return out.subarray(0, k)
  }
}
