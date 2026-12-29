import { NoteDetector, type HeardNote } from '../../src/audio/detector';
import { hertzOf } from '../../src/audio/pitch';
import type { Pluck } from './guitar';

/** Runs the detector as the page does, in blocks of 512 samples. */
export function listen(sampleRate: number, sound: Float32Array, lowestMidi: number): HeardNote[] {
  const heard: HeardNote[] = [];
  const detector = new NoteDetector(sampleRate, hertzOf(lowestMidi - 2), (note) => heard.push(note));
  for (let i = 0; i < sound.length; i += 512) detector.push(sound.subarray(i, i + 512), i);
  return heard;
}

export interface Rates {
  notes: number;
  /** Attack found within 50 ms, pitch within 50 cents. */
  right: number;
  /** A clear pitch that is not the played one. */
  wrong: number;
  /** Those of the wrong ones that are a whole number of octaves away. */
  octave: number;
  /** An attack without a clear pitch. */
  unsure: number;
  missed: number;
  /** Notes with a pitch that nobody played. */
  extra: number;
  /** Largest and median errors of the right notes. */
  worstMs: number;
  medianMs: number;
  worstCents: number;
}

export function measure(plucks: readonly Pluck[], heard: readonly HeardNote[]): Rates {
  const rates: Rates = { notes: plucks.length, right: 0, wrong: 0, octave: 0, unsure: 0, missed: 0, extra: 0, worstMs: 0, medianMs: 0, worstCents: 0 };
  const used = new Set<HeardNote>();
  const late: number[] = [];
  for (const { time, midi } of plucks) {
    const note = heard.find((one) => !one.soft && !used.has(one) && Math.abs(one.time - time) < 0.05);
    if (!note) {
      rates.missed++;
      continue;
    }
    used.add(note);
    if (note.midi === null) {
      rates.unsure++;
      continue;
    }
    const off = Math.abs(note.midi - midi);
    if (off >= 0.5) {
      rates.wrong++;
      if (off > 6 && Math.abs(off - 12 * Math.round(off / 12)) < 0.5) rates.octave++;
      continue;
    }
    rates.right++;
    late.push(Math.abs(note.time - time) * 1000);
    rates.worstCents = Math.max(rates.worstCents, off * 100);
  }
  rates.extra = heard.filter((note) => note.midi !== null && !used.has(note)).length;
  late.sort((a, b) => a - b);
  rates.worstMs = late.at(-1) ?? 0;
  rates.medianMs = late[late.length >> 1] ?? 0;
  return rates;
}
