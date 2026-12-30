import { afterAll, describe, expect, it } from 'vitest';
import { ExpectedSound, type HeardFrame } from '../../src/sync/align';
import { FOLLOW_EVERY, Follower } from '../../src/sync/follow';
import { videoToScore } from '../../src/sync/timing';
import type { Timing } from '../../src/sync/videoSession';
import { type Band, longSong, recordBand, trueScore } from './longSong';
import { type Tune, TUNES } from './tunes';
import { watch } from './watch';

/*
 * A song of more than six minutes, played by a band that is 1 to 3% away from the tablature and
 * moves by 1% in tempo, with drums, noise and a singer who is not written. The line-up listens to
 * the start, then the page follows the video. The error of the cursor is measured all along, and
 * printed for docs/video-search.md. The error with one tempo for the whole song is printed next to it.
 */

const SECONDS = 372;
/** Six minutes of sound are made and analyzed, which takes a while on a busy computer. */
const PATIENCE = 120_000;
const TAKES = [
  { tempo: 0.98, drums: 1, voice: 1, snr: 20, offset: 8.4, period: 190 },
  { tempo: 0.97, drums: 2, voice: 1, snr: 15, offset: 3.1, period: 230 },
  { tempo: 1.03, drums: 1, voice: 2, snr: 20, offset: 21.7, period: 170 },
  { tempo: 1.01, drums: 1, voice: 1.5, snr: 10, offset: 0, period: 260 },
];
const PARTS = ['start', 'middle', 'end'] as const;
/** Seconds of each part. */
const PART = 40;

type Errors = Record<(typeof PARTS)[number], number[]>;
const none = (): Errors => ({ start: [], middle: [], end: [] });
const middle = (values: number[]) => [...values].sort((a, b) => a - b)[values.length >> 1];
const told = (errors: Errors) => PARTS.map((part) => `${part} ${middle(errors[part]).toFixed(2)} / ${Math.max(...errors[part]).toFixed(2)}`).join(', ');

/** Plays the video from `from`, and gives the timing that the page had at each moment. */
export function followed(expected: ExpectedSound, timing: Timing, frames: readonly HeardFrame[], from = 0) {
  const follower = new Follower(expected, timing);
  let next = 0;
  let now = timing;
  let looks = 0;
  let sure = 0;
  const moments: { time: number; timing: Timing }[] = [];
  for (const frame of frames) {
    if (frame.time < from) continue;
    follower.hear(frame);
    if (frame.time >= next) {
      next = frame.time + FOLLOW_EVERY;
      const look = follower.look();
      if (look) {
        looks++;
        if (look.sure) sure++;
        now = look.timing;
      }
    }
    moments.push({ time: frame.time, timing: now });
  }
  return { moments, looks, sure, timing: now };
}

export function staysInTime(tune: Tune) {
  const before = none();
  const first = none();
  const second = none();
  let lookAlikes = 0;

  describe(`${tune}, more than six minutes with a band`, () => {
    it.each(TAKES)('stays in time at tempo $tempo, drums $drums, voice $voice', (take) => {
      const seed = 1 + TAKES.indexOf(take);
      const notes = longSong(tune, SECONDS, seed);
      const band: Band = { ...take, drift: 0.01, sampleRate: 22050, seconds: take.offset + SECONDS / take.tempo, seed };
      const frames = recordBand(notes, band);
      const { verdict } = watch(notes, frames);
      expect(verdict.kind).toBe('match');
      if (verdict.kind !== 'match') return;
      const start: Timing = { offset: verdict.offset, tempo: verdict.tempo, points: verdict.points };
      const line: Timing = { ...start, points: [] };
      const expected = new ExpectedSound(notes);
      const run = followed(expected, start, frames, start.offset);

      const add = (errors: Errors, time: number, { offset, tempo, points }: Timing) => {
        const score = trueScore(time, band);
        const error = Math.abs(videoToScore(time, offset, tempo, points) - score);
        const part = score < PART ? 'start' : Math.abs(score - SECONDS / 2) < PART / 2 ? 'middle' : score > SECONDS - PART ? 'end' : null;
        if (part && score > 0) errors[part].push(error);
        return error;
      };
      const mine = none();
      const again: number[] = [];
      for (const { time, timing } of run.moments) {
        add(before, time, line);
        add(first, time, timing);
        add(mine, time, timing);
        again.push(add(second, time, run.timing));
      }
      console.log(`${tune}, tempo ${take.tempo}, first play: ${told(mine)}`);
      expect(Math.max(...again), `second play, ${again.indexOf(Math.max(...again))} of ${again.length}`).toBeLessThan(0.25);
      for (const part of PARTS) expect(Math.max(...mine[part]), part).toBeLessThan(0.25);
    }, PATIENCE);

    it('is caught again after a jump far ahead', () => {
      const notes = longSong(tune, SECONDS, 7);
      const band: Band = { ...TAKES[0], drift: 0.01, sampleRate: 22050, seconds: 300, seed: 7 };
      const { moments } = followed(new ExpectedSound(notes), { offset: band.offset, tempo: band.tempo + 0.003, points: [] }, recordBand(notes, band), 230);
      const late = moments.filter(({ time }) => time > 230 + 24).map(({ time, timing }) => Math.abs(videoToScore(time, timing.offset, timing.tempo, timing.points) - trueScore(time, band)));
      expect(Math.max(...late)).toBeLessThan(0.25);
    }, PATIENCE);

    it('takes no time from a video that turns into another song', () => {
      const other = longSong(TUNES[(TUNES.indexOf(tune) + 1) % TUNES.length], 200, 9);
      const frames = recordBand(other, { ...TAKES[0], drift: 0.01, sampleRate: 22050, seconds: 190, offset: 0, seed: 9 });
      const { looks, sure } = followed(new ExpectedSound(longSong(tune, SECONDS, 1)), { offset: -60, tempo: 1, points: [] }, frames);
      lookAlikes = sure;
      expect(looks).toBeGreaterThan(35);
      expect(sure).toBeLessThanOrEqual(1);
    }, PATIENCE);

    afterAll(() =>
      console.log(`${tune}, error of the cursor in seconds (median / worst)\n  one tempo from the corrected start: ${told(before)}\n  first play: ${told(first)}\n  second play: ${told(second)}\n  other song: ${lookAlikes} looks taken for sure`),
    );
  });
}
