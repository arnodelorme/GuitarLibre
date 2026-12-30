import type { SoundingNote } from '../../src/notation/expected';
import type { HeardFrame } from '../../src/sync/align';
import { hertzOf } from '../../src/audio/pitch';
import { noiseSource, play } from './guitar';
import { hear, inventTune, tracksOf, type Tune } from './tunes';

/** A demonstration tune again and again, with another melody and other instruments at each turn, as verses and solos do. */
export function longSong(tune: Tune, seconds: number, seed = 1): SoundingNote[] {
  const tracks = tracksOf(tune);
  // Turns last whole bars of the tune, up to its last attack and a little more.
  const turn = Math.max(...tracks.flat().map((note) => note.end));
  const notes: SoundingNote[] = [];
  for (let pass = 0; pass * turn < seconds; pass++) {
    const at = pass * turn;
    tracks.forEach((track, i) => {
      if (pass % 3 === 1 && i === 1) return;
      const octave = pass % 4 === 2 && i === 0 ? 12 : 0;
      for (const note of track) notes.push({ time: note.time + at, end: note.end + at, midi: note.midi + octave });
    });
    if (pass > 0) for (const note of inventTune(seed * 31 + pass * 977, turn)) if (note.midi > 60) notes.push({ time: note.time + at, end: Math.min(note.end + at, at + turn), midi: note.midi });
  }
  return notes.filter((note) => note.time < seconds);
}

export interface Band {
  /** Seconds before bar 1. */
  offset: number;
  /** General tempo against the tablature. */
  tempo: number;
  /** The tempo goes this much up and down, as a share, over `period` seconds. */
  drift: number;
  period: number;
  sampleRate: number;
  seconds: number;
  /** Loudness against a note of the tablature. 0 for none. */
  drums: number;
  voice: number;
  snr: number;
  seed?: number;
}

/** The time of the score at a time of the recording, which moves in tempo. */
export function trueScore(time: number, { offset, tempo, drift, period }: Band): number {
  const t = time - offset;
  const turn = (2 * Math.PI) / period;
  return tempo * (t + (drift / turn) * (1 - Math.cos(turn * t)));
}

/** A band plays the tablature: a tempo that moves, drums, noise, and a singer whose notes are not written. */
export function bandSound(notes: readonly SoundingNote[], band: Band): Float32Array {
  const { sampleRate: rate, seconds, seed = 1 } = band;
  const videoOf = (score: number) => {
    let time = band.offset + score / band.tempo;
    for (let i = 0; i < 8; i++) time -= (trueScore(time, band) - score) / band.tempo;
    return time;
  };
  const plucks = notes
    .map(({ time, end, midi }) => ({ time: videoOf(time), midi, length: Math.min(3, Math.max(0.1, videoOf(end) - videoOf(time))) }))
    .filter(({ time }) => time >= 0 && time < seconds);
  const sound = play(rate, seconds, plucks, { snr: band.snr, seed });
  const random = noiseSource(seed + 77);
  for (let i = 0; i < 20; i++) random();

  if (band.drums > 0) {
    // A kick, a hi-hat and a snare in turn, twice per second of the score.
    for (let beat = 0; ; beat++) {
      const start = Math.round(videoOf(beat * 0.5) * rate);
      if (start >= sound.length) break;
      const snare = beat % 2 === 1;
      let low = 0;
      for (let i = 0; i < 0.25 * rate && start + i < sound.length; i++) {
        const t = i / rate;
        const hiss = random();
        low += 0.3 * (hiss - low);
        const hit = snare ? low * 2 * Math.exp(-t * 18) + 0.6 * Math.sin(2 * Math.PI * 190 * t) * Math.exp(-t * 25) : Math.sin(2 * Math.PI * (50 * t + 4 * (1 - Math.exp(-t * 30)))) * Math.exp(-t * 14);
        sound[start + i] += 0.25 * band.drums * (hit + 0.3 * hiss * Math.exp(-t * 60));
      }
    }
  }

  if (band.voice > 0) {
    // Long notes with vibrato and slides, near the key but with their own rhythm, in phrases with rests.
    let phase = 0;
    let pitch = 62;
    let time = band.offset + 20;
    while (time < seconds) {
      const target = 57 + Math.round((random() + 1) * 8);
      const length = 0.35 + (random() + 1) * 0.6;
      const start = Math.round(time * rate);
      const count = Math.round(length * rate);
      for (let i = 0; i < count && start + i < sound.length; i++) {
        const t = i / rate;
        pitch += (target - pitch) * (12 / rate);
        phase += (2 * Math.PI * hertzOf(pitch + 0.35 * Math.sin(2 * Math.PI * 5.5 * t))) / rate;
        const shape = Math.min(1, t / 0.05, (length - t) / 0.08);
        sound[start + i] += 0.14 * band.voice * Math.max(0, shape) * (0.6 * Math.sin(phase) + 0.5 * Math.sin(2 * phase) + 0.35 * Math.sin(3 * phase) + 0.2 * Math.sin(4 * phase) + 0.1 * Math.sin(5 * phase));
      }
      time += length + (random() > 0.5 ? 1.5 : 0.05);
    }
  }
  return sound;
}

/** The same, turned into what the page keeps of it. */
export const recordBand = (notes: readonly SoundingNote[], band: Band): HeardFrame[] => hear(bandSound(notes, band), band.sampleRate);
