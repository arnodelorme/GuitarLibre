import FFT from 'fft.js';
import { midiOf } from './pitch';

/** Parts of an octave that are told apart: three for each semitone, so that a recording slightly out of tune still fits. */
export const PARTS = 36;

/** Which notes sound at one moment, whatever their octave. */
export interface ChromaFrame {
  /** Middle of the window, in seconds on the clock of the samples. */
  time: number;
  /** Strength of each part of the octave. C, in tune, is the first. */
  parts: Float32Array;
  /** Level in dB, where 0 is the loudest the input can carry. */
  level: number;
}

const WINDOW_SECONDS = 0.17;
const LOWEST = 70;
const HIGHEST = 2100;
/** Peaks this much weaker than the strongest one are left out: they are noise, or leaks of the window. */
const WEAKEST = 0.03;

/** The length of the analysis in samples: a power of two of about 0.17 seconds. */
export const chromaWindow = (sampleRate: number): number => 2 ** Math.round(Math.log2(WINDOW_SECONDS * sampleRate));

/** Turns sound into the strength of each note name, about 20 times per second. The sound is forgotten at once. */
export class ChromaMeter {
  readonly window: number;
  readonly hop: number;
  private readonly rate: number;
  private readonly onFrame: (frame: ChromaFrame) => void;
  private readonly fft: FFT;
  private readonly shape: Float32Array;
  private readonly recent: Float32Array;
  private readonly input: number[];
  private readonly output: number[];
  /** Number of the sample after the newest one, or null before the first. */
  private end: number | null = null;
  private held = 0;
  private filled = 0;

  constructor(sampleRate: number, onFrame: (frame: ChromaFrame) => void) {
    this.rate = sampleRate;
    this.onFrame = onFrame;
    this.window = chromaWindow(sampleRate);
    this.hop = this.window / 4;
    this.fft = new FFT(this.window);
    this.shape = Float32Array.from({ length: this.window }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / this.window));
    this.recent = new Float32Array(this.window);
    this.input = new Array<number>(this.window).fill(0);
    this.output = this.fft.createComplexArray();
  }

  /** Adds samples. `first` is the number of the first one: after a gap everything starts again. */
  push(samples: Float32Array, first: number) {
    if (first !== this.end) this.held = this.filled = 0;
    let read = 0;
    while (read < samples.length) {
      const count = Math.min(this.hop - this.filled, samples.length - read);
      this.recent.copyWithin(0, count);
      this.recent.set(samples.subarray(read, read + count), this.window - count);
      read += count;
      this.filled += count;
      this.held += count;
      if (this.filled < this.hop) continue;
      this.filled = 0;
      if (this.held >= this.window) this.analyze((first + read - this.window / 2) / this.rate);
    }
    this.end = first + samples.length;
  }

  private analyze(time: number) {
    let power = 0;
    for (let i = 0; i < this.window; i++) {
      this.input[i] = this.recent[i] * this.shape[i];
      power += this.recent[i] ** 2;
    }
    this.fft.realTransform(this.output, this.input);
    const width = this.rate / this.window;
    const from = Math.floor(LOWEST / width);
    const to = Math.ceil(HIGHEST / width);
    const size = new Float32Array(to + 2);
    let strongest = 0;
    for (let k = from - 1; k <= to + 1; k++) {
      size[k] = Math.hypot(this.output[2 * k], this.output[2 * k + 1]);
      strongest = Math.max(strongest, size[k]);
    }
    const parts = new Float32Array(PARTS);
    for (let k = from; k <= to; k++) {
      if (size[k] < strongest * WEAKEST || size[k] < size[k - 1] || size[k] <= size[k + 1] || size[k] < 1e-9) continue;
      // The true frequency lies between two lines of the spectrum: a parabola through three of them finds it.
      const [a, b, c] = [size[k - 1], size[k], size[k + 1]].map((value) => Math.log(value + 1e-12));
      const hertz = (k + (0.5 * (a - c)) / (a - 2 * b + c)) * width;
      const part = Math.round((midiOf(hertz) * PARTS) / 12);
      parts[((part % PARTS) + PARTS) % PARTS] += Math.sqrt(size[k]);
    }
    this.onFrame({ time, parts, level: 10 * Math.log10(power / this.window + 1e-12) });
  }
}
