import FFT from 'fft.js';
import { PitchDetector } from 'pitchy';
import { median, midiOf } from './pitch';

/** One plucked note. Times are seconds on the clock of the samples. */
export interface HeardNote {
  time: number;
  /** MIDI number with decimals, or null when the pitch was not clear enough to say. */
  midi: number | null;
  /** From 0 to 1, how periodic the sound was. */
  clarity: number;
  /** The pitch changed without a new attack, as in a hammer-on, a slide or a bend. */
  soft: boolean;
}

/** What is heard at one moment, for the level meter and the tuner. */
export interface Reading {
  time: number;
  /** Level in dB, where 0 is the loudest the input can carry. */
  level: number;
  midi: number | null;
}

/** Shortest window, in seconds, before it is rounded up to a power of two. */
const SHORT_WINDOW = 0.042;
const LONG_WINDOW = 0.084;
/** The window must hold this many periods of the lowest note. */
const PERIODS = 3;
const CLEAR = 0.9;
/** Frames that must agree before a note is named. */
const AGREE = 3;
const AGREE_SEMITONES = 0.35;
/** After an attack, samples skipped because the pick makes noise. */
const ATTACK = 0.006;
/** Time left to a note to become clear, after its first full window. */
const PATIENCE = 0.09;
const REFRACTORY = 0.05;
const QUIETEST_DB = -65;
/** Hiss above this frequency, in Hz, is taken out before the pitch is looked for. */
const TOP = 3000;

export const windowFor = (sampleRate: number, lowestHertz: number): number => {
  const seconds = PERIODS / lowestHertz <= SHORT_WINDOW ? SHORT_WINDOW : LONG_WINDOW;
  return 2 ** Math.ceil(Math.log2(seconds * sampleRate));
};

/**
 * Finds plucked single notes in a stream of samples. Attacks come from the rise of the spectrum,
 * pitches from the McLeod method of Pitchy on windows that start after the attack.
 */
export class NoteDetector {
  readonly window: number;
  /** Samples between two looks at the spectrum. The pitch is looked for every second time. */
  readonly hop: number;
  private odd = false;
  private readonly rate: number;
  private readonly lowest: number;
  private readonly onNote: (note: HeardNote) => void;
  private readonly onReading: (reading: Reading) => void;
  private readonly pitch: PitchDetector<Float32Array>;
  private readonly recent: Float32Array;
  /** The same samples without the hiss. */
  private readonly smooth: Float32Array;
  private readonly filter: LowPass;
  private readonly flux: SpectralRise;
  /** Samples received since the last analysis. */
  private filled = 0;
  /** Number, on the clock of the input, of the sample after the newest one. */
  private end = 0;
  private started = false;
  /** Samples received since the start or the last gap. */
  private held = 0;
  /** Noise floor in dB. */
  private floor = -60;
  private pending: { at: number; pitches: number[]; clarity: number } | null = null;
  private lastAttack = -Infinity;
  /** The note that sounds, to notice when it changes without an attack. */
  private current: number | null = null;
  private drift: number[] = [];

  constructor(sampleRate: number, lowestHertz: number, onNote: (note: HeardNote) => void, onReading: (reading: Reading) => void = () => undefined) {
    this.rate = sampleRate;
    this.lowest = lowestHertz;
    this.window = windowFor(sampleRate, lowestHertz);
    this.hop = windowFor(sampleRate, 1000) / 8;
    this.pitch = PitchDetector.forFloat32Array(this.window);
    this.recent = new Float32Array(this.window);
    this.smooth = new Float32Array(this.window);
    this.filter = new LowPass(sampleRate, TOP);
    this.flux = new SpectralRise(this.hop * 4);
    this.onNote = onNote;
    this.onReading = onReading;
  }

  /** Every note that started before this time was already reported. */
  get settled(): number {
    const now = this.end / this.rate;
    return Math.min(this.pending?.at ?? Infinity, now - this.window / 2 / this.rate - 0.05);
  }

  /** Adds samples. `first` is the number of the first one: after a gap everything starts again. */
  push(samples: Float32Array, first: number) {
    if (!this.started || first !== this.end + this.filled) this.restart(first);
    let read = 0;
    while (read < samples.length) {
      const count = Math.min(this.hop - this.filled, samples.length - read);
      this.recent.copyWithin(0, count);
      this.recent.set(samples.subarray(read, read + count), this.window - count);
      this.smooth.copyWithin(0, count);
      this.filter.run(this.recent.subarray(this.window - count), this.smooth.subarray(this.window - count));
      read += count;
      this.filled += count;
      if (this.filled === this.hop) {
        this.end += this.hop;
        this.held += this.hop;
        this.filled = 0;
        this.analyze();
      }
    }
  }

  private restart(first: number) {
    this.started = true;
    this.end = first;
    this.filled = 0;
    this.held = 0;
    this.recent.fill(0);
    this.smooth.fill(0);
    this.filter.restart();
    this.flux.restart();
    this.pending = null;
    this.lastAttack = -Infinity;
    this.current = null;
    this.drift = [];
  }

  private analyze() {
    const now = this.end / this.rate;
    const level = decibels(this.recent.subarray(this.window - this.hop * 4));
    // The floor falls at once and climbs slowly, so a long note does not pass for noise.
    const seconds = this.hop / this.rate;
    this.floor = Math.min(-40, Math.max(-100, level < this.floor ? level : this.floor + 1.5 * seconds));
    const loud = level > Math.max(QUIETEST_DB, this.floor + 8);

    const attack = this.flux.next(this.recent.subarray(this.window - this.flux.size), this.floor);
    if (attack !== null && loud) {
      const at = now - attack * seconds - this.flux.delay / this.rate;
      if (at - this.lastAttack > REFRACTORY) this.begin(at);
    }

    this.odd = !this.odd;
    if (this.odd) return;
    let midi: number | null = null;
    let clarity = 0;
    if (loud && this.held >= this.window) {
      const [hertz, clear] = this.pitch.findPitch(this.smooth, this.rate);
      clarity = clear;
      if (clear >= CLEAR && hertz >= this.lowest * 0.9 && hertz < 1500) midi = midiOf(hertz);
    }
    this.onReading({ time: now, level, midi });
    if (this.pending) this.follow(now, midi, clarity);
    else this.watch(now, midi, clarity, loud);
  }

  private begin(at: number) {
    if (this.pending) this.finish();
    this.lastAttack = at;
    this.pending = { at, pitches: [], clarity: 0 };
    this.drift = [];
  }

  /** Listens to the note that has just started, until its pitch is steady. */
  private follow(now: number, midi: number | null, clarity: number) {
    const note = this.pending!;
    const start = now - this.window / this.rate;
    if (start < note.at + ATTACK) return;
    note.clarity = Math.max(note.clarity, clarity);
    if (midi === null) note.pitches = [];
    else {
      if (note.pitches.length > 0 && Math.abs(midi - note.pitches[note.pitches.length - 1]) > AGREE_SEMITONES) note.pitches = [];
      note.pitches.push(midi);
    }
    if (note.pitches.length >= AGREE || start > note.at + ATTACK + PATIENCE) this.finish();
  }

  private finish() {
    const { at, pitches, clarity } = this.pending!;
    this.pending = null;
    this.current = pitches.length >= AGREE ? median(pitches) : null;
    this.onNote({ time: at, midi: this.current, clarity, soft: false });
  }

  /** Notices a new pitch that came without an attack. */
  private watch(now: number, midi: number | null, clarity: number, loud: boolean) {
    if (!loud) this.current = null;
    if (midi === null || this.current === null || Math.abs(midi - this.current) < 0.7 || related(midi, this.current)) {
      this.drift = [];
      return;
    }
    if (this.drift.length > 0 && Math.abs(midi - this.drift[this.drift.length - 1]) > AGREE_SEMITONES) this.drift = [];
    this.drift.push(midi);
    if (this.drift.length < AGREE) return;
    this.current = median(this.drift);
    // A window names the new pitch once it holds more of it than of the old one.
    const time = now - (this.window / 2 + (this.drift.length - 1) * 2 * this.hop) / this.rate;
    this.drift = [];
    this.onNote({ time, midi: this.current, clarity, soft: true });
  }
}

/**
 * True when one frequency is a small multiple of the other (2 to 6). Pitch detectors confuse such
 * notes, above all when another string still rings.
 */
export function related(a: number, b: number): boolean {
  const gap = Math.abs(a - b);
  return [2, 3, 4, 5, 6].some((ratio) => Math.abs(gap - 12 * Math.log2(ratio)) < 0.5);
}

/** Butterworth low-pass filter of order 2. It runs forward only, and delays low notes by about 0.1 ms. */
class LowPass {
  private readonly b: number;
  private readonly a1: number;
  private readonly a2: number;
  private x1 = 0;
  private x2 = 0;
  private y1 = 0;
  private y2 = 0;

  constructor(sampleRate: number, hertz: number) {
    const k = Math.tan((Math.PI * hertz) / sampleRate);
    const scale = 1 / (1 + Math.SQRT2 * k + k * k);
    this.b = k * k * scale;
    this.a1 = 2 * (k * k - 1) * scale;
    this.a2 = (1 - Math.SQRT2 * k + k * k) * scale;
  }

  restart() {
    this.x1 = this.x2 = this.y1 = this.y2 = 0;
  }

  run(input: Float32Array, output: Float32Array) {
    for (let i = 0; i < input.length; i++) {
      const x = input[i];
      const y = this.b * (x + 2 * this.x1 + this.x2) - this.a1 * this.y1 - this.a2 * this.y2;
      this.x2 = this.x1;
      this.x1 = x;
      this.y2 = this.y1;
      this.y1 = y;
      output[i] = y;
    }
  }
}

function decibels(samples: Float32Array): number {
  let sum = 0;
  for (const value of samples) sum += value * value;
  return 10 * Math.log10(sum / samples.length + 1e-12);
}

/** Frames compared with the one this far back. */
const LAG = 3;
/** Frames after a peak that must be lower, before it is reported. */
const CONFIRM = 3;
const HISTORY = 24;
const RISE = 0.11;

/** How much the spectrum rises from one moment to the next, on a logarithmic scale. */
class SpectralRise {
  readonly size: number;
  /** Samples between an attack and the end of the window in which the rise peaks. */
  readonly delay: number;
  private readonly fft: FFT;
  private readonly shape: Float32Array;
  private readonly input: number[];
  private readonly output: number[];
  private past: Float32Array[] = [];
  private rises: number[] = [];

  constructor(size: number) {
    this.size = size;
    this.delay = size * 0.6;
    this.fft = new FFT(size);
    this.shape = Float32Array.from({ length: size }, (_, i) => (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / size)) / (size / 4));
    this.input = new Array<number>(size).fill(0);
    this.output = this.fft.createComplexArray();
  }

  restart() {
    this.past = [];
    this.rises = [];
  }

  /** The number of frames since an attack when one is found, or null. */
  next(samples: Float32Array, floor: number): number | null {
    for (let i = 0; i < this.size; i++) this.input[i] = samples[i] * this.shape[i];
    this.fft.realTransform(this.output, this.input);
    // Sounds near the noise floor hardly count.
    const unit = Math.max(1e-5, 10 ** (floor / 20)) * 0.3;
    const bins = this.size / 4;
    const now = new Float32Array(bins);
    for (let k = 0; k < bins; k++) now[k] = Math.log10(1 + Math.hypot(this.output[2 * k], this.output[2 * k + 1]) / unit);
    this.past.push(now);
    let rise = 0;
    if (this.past.length > LAG) {
      const before = this.past.shift()!;
      for (let k = 1; k < bins - 1; k++) rise += Math.max(0, now[k] - Math.max(before[k - 1], before[k], before[k + 1]));
      rise /= bins;
    }
    this.rises.push(rise);
    if (this.rises.length > HISTORY) this.rises.shift();

    const at = this.rises.length - 1 - CONFIRM;
    if (at < 1) return null;
    const peak = this.rises[at];
    const usual = median(this.rises.slice(0, at));
    const highest = this.rises.every((value, i) => Math.abs(i - at) > CONFIRM || i === at || value < peak);
    return highest && peak > RISE + 1.5 * usual ? CONFIRM : null;
  }
}
