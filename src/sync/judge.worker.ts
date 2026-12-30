import type { SoundingNote } from '../notation/expected';
import { ExpectedSound, type HeardFrame } from './align';
import { Follower, type Look } from './follow';
import { VideoJudge, type Verdict } from './verdict';
import type { Timing } from './videoSession';

export type JudgeOrder =
  | { notes: SoundingNote[] }
  /** The video was lined up: from now on only its time is corrected. */
  | { notes: SoundingNote[]; follow: Timing }
  /** The video went elsewhere: what was heard before is forgotten. */
  | { restart: true }
  | { frames: (HeardFrame & { level: number })[] }
  /** Asks for a verdict. `over` means that nothing more will be heard. */
  | { over: boolean };

export type JudgeAnswer = Verdict | { kind: 'followed'; look: Look | null };

let judge: VideoJudge | null = null;
let follower: Follower | null = null;

self.onmessage = ({ data }: MessageEvent<JudgeOrder>) => {
  if ('follow' in data) follower = new Follower(new ExpectedSound(data.notes), data.follow);
  else if ('notes' in data) judge = new VideoJudge(data.notes);
  else if ('restart' in data) (follower ?? judge)?.restart();
  else if ('frames' in data) {
    for (const frame of data.frames) {
      follower?.hear(frame);
      judge?.hear(frame, frame.level);
    }
  } else if (follower) postMessage({ kind: 'followed', look: follower.look() } satisfies JudgeAnswer);
  else if (judge) postMessage(judge.look(data.over) satisfies JudgeAnswer);
};
