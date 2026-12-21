/**
 * AudioWorklet capture processor for tasmee.
 *
 * Receives microphone audio from a MediaStreamAudioSourceNode, downmixes to
 * mono and forwards fixed-size Float32Array chunks to the main thread. Runs at
 * the AudioContext sample rate; the main thread resamples to 16 kHz if the
 * context could not be created at 16 kHz.
 */
class TasmeeCaptureProcessor extends AudioWorkletProcessor {
  constructor() {
    super()
    this.chunkSize = 2048
    this.buffer = new Float32Array(this.chunkSize)
    this.offset = 0
    this.muted = false
    this.port.onmessage = (event) => {
      const data = event.data
      if (data === 'stop') this.muted = true
      else if (data === 'start') this.muted = false
    }
  }

  process(inputs) {
    if (this.muted) return true
    const input = inputs[0]
    const channels = input ? input.length : 0
    const first = channels > 0 ? input[0] : null
    const len = first ? first.length : 128
    for (let i = 0; i < len; i++) {
      let sample = 0
      if (channels === 1) {
        sample = first[i]
      } else if (channels > 1) {
        for (let c = 0; c < channels; c++) sample += input[c][i]
        sample /= channels
      }
      this.buffer[this.offset++] = sample
      if (this.offset === this.chunkSize) {
        const out = this.buffer
        this.port.postMessage(out, [out.buffer])
        this.buffer = new Float32Array(this.chunkSize)
        this.offset = 0
      }
    }
    // Keep the processor alive while the capture is active.
    return true
  }
}

registerProcessor('tasmee-capture', TasmeeCaptureProcessor)
