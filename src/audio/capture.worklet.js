/* global AudioWorkletProcessor, registerProcessor, currentFrame */

const BLOCK = 512;

/** Hands the sound of the input to the detector, in blocks numbered on the clock of the context. */
class Capture extends AudioWorkletProcessor {
  constructor() {
    super();
    this.block = new Float32Array(BLOCK);
    this.used = 0;
    this.detector = null;
    this.port.onmessage = ({ data }) => {
      this.detector = data;
    };
  }

  process([channels]) {
    const count = channels.length;
    const frames = count > 0 ? channels[0].length : 128;
    for (let i = 0; i < frames; i++) {
      // The guitar may be on either input of an audio interface.
      let sum = 0;
      for (let c = 0; c < count; c++) sum += channels[c][i];
      this.block[this.used++] = count > 1 ? sum / count : sum;
      if (this.used === BLOCK) {
        const samples = this.block;
        this.detector?.postMessage({ first: currentFrame + i + 1 - BLOCK, samples }, [samples.buffer]);
        this.block = new Float32Array(BLOCK);
        this.used = 0;
      }
    }
    return true;
  }
}

registerProcessor('capture', Capture);
