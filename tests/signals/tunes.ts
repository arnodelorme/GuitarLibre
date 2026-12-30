import { readFileSync } from 'node:fs';
import * as alphaTab from '@coderline/alphatab';
import { ChromaMeter } from '../../src/audio/chroma';
import { soundingNotes, type SoundingNote } from '../../src/notation/expected';
import type { HeardFrame } from '../../src/sync/align';
import { noiseSource, play } from './guitar';

export const TUNES = ['two-string-walk', 'rain-on-the-skylight', 'twelve-bar-errand'] as const;
export type Tune = (typeof TUNES)[number];

/** The notes of each track of a demonstration tune, as the page gets them. */
export function tracksOf(tune: Tune): SoundingNote[][] {
  const settings = new alphaTab.Settings();
  const bytes = new Uint8Array(readFileSync(new URL(`../../src/demo/${tune}.alphatex`, import.meta.url)));
  const score = alphaTab.importer.ScoreLoader.loadScoreFromBytes(bytes, settings);
  const generator = new alphaTab.midi.MidiFileGenerator(score, settings, new alphaTab.midi.AlphaSynthMidiFileHandler(new alphaTab.midi.MidiFile()));
  generator.generate();
  return score.tracks.map((track) => soundingNotes([track], generator.tickLookup)).filter((notes) => notes.length > 0);
}

export interface Recording {
  /** Seconds before bar 1. */
  offset: number;
  /** Above 1, faster than the tablature. */
  tempo: number;
  /** Decibels between the notes and the noise. */
  snr: number;
  sampleRate: number;
  seconds: number;
  /** Cents by which all is out of tune. */
  detuned?: number;
  /** Semitones by which all is moved. */
  shift?: number;
  seed?: number;
}

/** What a video of this tune would sound like. */
export function perform(notes: readonly SoundingNote[], { offset, tempo, snr, sampleRate, seconds, detuned = 0, shift = 0, seed = 1 }: Recording): Float32Array {
  const plucks = notes
    .map(({ time, end, midi }) => ({ time: offset + time / tempo, midi: midi + shift + detuned / 100, length: Math.min(3, Math.max(0.1, (end - time) / tempo)) }))
    .filter(({ time }) => time >= 0 && time < seconds);
  return play(sampleRate, seconds, plucks, { snr, seed });
}

/** The same, turned into what the page keeps of it. */
export const record = (notes: readonly SoundingNote[], recording: Recording): HeardFrame[] => hear(perform(notes, recording), recording.sampleRate);

export function hear(sound: Float32Array, sampleRate: number): HeardFrame[] {
  const frames: HeardFrame[] = [];
  const meter = new ChromaMeter(sampleRate, (frame) => frames.push(frame));
  for (let i = 0; i < sound.length; i += 512) meter.push(sound.subarray(i, i + 512), i);
  return frames;
}

/** A tune nobody wrote, in a key that suits the other tunes: chords and a melody, one step after the other at random. */
export function inventTune(seed: number, seconds: number): SoundingNote[] {
  const random = noiseSource(seed);
  const pick = (count: number) => Math.min(count - 1, Math.floor(((random() + 1) / 2) * count));
  // The first turns of the generator are alike for close seeds.
  for (let i = 0; i < 20; i++) random();
  const scale = [0, 2, 4, 5, 7, 9, 11];
  const key = [0, 0, 7, 9][pick(4)];
  const beat = 0.45 + pick(30) / 100;
  const at = (degree: number) => key + scale[degree % 7] + 12 * Math.floor(degree / 7);
  const notes: SoundingNote[] = [];
  let melody = 7;
  for (let time = 0, bar = 0; time < seconds; time += 4 * beat, bar++) {
    const root = [0, 3, 4, 5, 1, 2][pick(6)];
    for (const [i, degree] of [root, root + 4, root + 7, root + 9].entries()) {
      notes.push({ time: time + i * beat, end: time + 4 * beat, midi: 40 + at(degree) });
    }
    for (let i = 0; i < 4; i++) {
      melody = Math.min(14, Math.max(2, melody + pick(5) - 2));
      notes.push({ time: time + i * beat, end: time + (i + 1) * beat, midi: 55 + at(melody) });
    }
  }
  return notes;
}
