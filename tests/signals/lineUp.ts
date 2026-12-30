import { afterAll, describe, expect, it } from 'vitest';
import type { SoundingNote } from '../../src/notation/expected';
import { inventTune, record, tracksOf, TUNES, type Tune } from './tunes';
import { watch } from './watch';

/*
 * Synthetic recordings as the video, heard as the page hears them: the tune of the tablature under
 * many conditions, then other tunes, which must never be taken for it. The rates are printed for
 * docs/video-search.md. One file for each tune and part, so that they run side by side.
 */

const middle = (values: number[]) => [...values].sort((a, b) => a - b)[values.length >> 1];

const TAKES = [
  // Seconds before bar 1, tempo, dB between the notes and the noise, sampling rate.
  { offset: 0, tempo: 1, snr: 40, sampleRate: 48000 },
  { offset: 3.21, tempo: 0.95, snr: 20, sampleRate: 44100 },
  { offset: 8.88, tempo: 1.05, snr: 20, sampleRate: 48000 },
  { offset: 17.43, tempo: 0.98, snr: 10, sampleRate: 44100 },
  { offset: 29.95, tempo: 1.02, snr: 10, sampleRate: 48000 },
  { offset: 44.07, tempo: 1.01, snr: 0, sampleRate: 44100 },
  { offset: 60, tempo: 1, snr: 20, sampleRate: 48000 },
  { offset: 60, tempo: 0.95, snr: 10, sampleRate: 44100, detuned: 30 },
  { offset: 12.5, tempo: 1.05, snr: 0, sampleRate: 48000, detuned: -30 },
];

export function findsItsTune(tune: Tune) {
  const tracks = tracksOf(tune);
  const all = tracks.flat();
  const length = Math.max(...all.map((note) => note.time));
  const counts = { cases: 0, match: 0, mismatch: 0, unsure: 0, silent: 0 };
  const errors: number[] = [];
  const tempoErrors: number[] = [];
  const waits: number[] = [];

  const check = (notes: SoundingNote[], take: (typeof TAKES)[number]) => {
    const { verdict, after } = watch(all, record(notes, { ...take, seconds: 90 }));
    counts.cases++;
    if (verdict.kind !== 'listening') counts[verdict.kind]++;
    if (verdict.kind === 'match') {
      errors.push(Math.abs(verdict.offset - take.offset));
      tempoErrors.push(Math.abs(verdict.tempo - take.tempo) * 100);
      waits.push(after - take.offset);
      expect(Math.abs(verdict.offset - take.offset)).toBeLessThan(0.15);
      // What counts is how far the cursor has drifted when the tune ends.
      expect(Math.abs(verdict.tempo - take.tempo) * length).toBeLessThan(0.25);
    }
    return verdict.kind;
  };

  describe(`${tune} in a video`, () => {
    it.each(TAKES)('is found at $offset s, tempo $tempo, noise $snr dB below', (take) => {
      expect(check(all, take)).toBe('match');
    });
    it.each(tracks.map((_, i) => i))('is not refused with instrument %i alone, or without it', (i) => {
      const without = tracks.filter((_, j) => j !== i).flat();
      expect(check(tracks[i], { offset: 5.55, tempo: 0.99, snr: 15, sampleRate: 44100 })).not.toBe('mismatch');
      expect(check(without, { offset: 21.2, tempo: 1.03, snr: 15, sampleRate: 48000 })).not.toBe('mismatch');
    });
    it('is found under another melody', () => {
      expect(check([...all, ...inventTune(5, 60)], { offset: 7.7, tempo: 1.01, snr: 20, sampleRate: 44100 })).toBe('match');
    });
    afterAll(() =>
      console.log(
        `${tune}, same tune: ${JSON.stringify(counts)}, offset error median ${middle(errors).toFixed(3)} s, worst ${Math.max(...errors).toFixed(3)} s, tempo error median ${middle(tempoErrors).toFixed(2)}%, worst ${Math.max(...tempoErrors).toFixed(2)}%, ` +
          `found ${middle(waits).toFixed(0)} s after bar 1 (median), ${Math.max(...waits).toFixed(0)} s at most`,
      ),
    );
  });
}

export function refusesOtherTunes(tune: Tune, seed: number) {
  const all = tracksOf(tune).flat();
  const counts = { cases: 0, match: 0, mismatch: 0, unsure: 0, silent: 0 };
  const others = [
    ...TUNES.filter((other) => other !== tune).flatMap((other) => [tracksOf(other).flat(), tracksOf(other)[0]]),
    ...Array.from({ length: 16 }, (_, i) => inventTune(seed + i * 977, 80)),
  ];
  describe(`another tune in the video than ${tune}`, () => {
    it.each(others.map((notes, i) => ({ notes, i })))('is not taken for it ($i)', ({ notes, i }) => {
      const { verdict } = watch(all, record(notes, { offset: (i * 7.3) % 40, tempo: 1, snr: 20, sampleRate: i % 2 ? 44100 : 48000, seconds: 90 }));
      counts.cases++;
      if (verdict.kind !== 'listening') counts[verdict.kind]++;
      expect(verdict.kind).not.toBe('match');
    });
    it('is refused plainly most of the time', () => expect(counts.mismatch).toBeGreaterThan(counts.cases * 0.8));
    it.each([-1, 2])('is told apart from the same tune %i semitones away', (shift) => {
      const { verdict } = watch(all, record(all, { offset: 4, tempo: 1, snr: 20, sampleRate: 44100, seconds: 60, shift }));
      expect(verdict).toEqual({ kind: 'mismatch', shift });
    });
    afterAll(() => console.log(`${tune}, other tunes: ${JSON.stringify(counts)}`));
  });
}
