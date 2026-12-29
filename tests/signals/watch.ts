import type { SoundingNote } from '../../src/notation/expected';
import type { HeardFrame } from '../../src/sync/align';
import { LONGEST, LOOK_EVERY, VideoJudge, type Verdict } from '../../src/sync/verdict';

/** Lets the judge listen as the page does, one look after the other. Also gives the seconds it took. */
export function watch(tablature: readonly SoundingNote[], frames: readonly HeardFrame[]): { verdict: Verdict; after: number } {
  const judge = new VideoJudge(tablature);
  let next = LOOK_EVERY;
  for (const frame of frames) {
    if (frame.time > LONGEST) break;
    judge.hear(frame, -20);
    if (frame.time < next) continue;
    next += LOOK_EVERY;
    const verdict = judge.look(false);
    if (verdict.kind !== 'listening') return { verdict, after: frame.time };
  }
  return { verdict: judge.look(true), after: LONGEST };
}
