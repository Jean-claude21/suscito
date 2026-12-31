// The microphone's own thread: whatever its rate, pieces of 40 ms, 16 bits, 16 kHz.
const RATE = 16000;
registerProcessor(
  'mic',
  class extends AudioWorkletProcessor {
    constructor() {
      super();
      this.piece = new Int16Array(RATE * 0.04);
      this.n = 0;
      this.sum = 0;
      this.count = 0;
      this.at = 0;
    }
    process([input]) {
      for (const v of input[0] ?? []) {
        this.sum += v;
        this.count++;
        this.at += RATE;
        if (this.at < sampleRate) continue;
        this.at -= sampleRate;
        // The mean of what came since the last one: nothing sharp folds back.
        this.piece[this.n++] = Math.max(-1, Math.min(1, this.sum / this.count)) * 32767;
        this.sum = this.count = 0;
        if (this.n < this.piece.length) continue;
        this.port.postMessage(this.piece.slice().buffer);
        this.n = 0;
      }
      return true;
    }
  },
);
