import type { SoundingNote } from '../notation/expected';
import type { HeardFrame } from './align';
import { VideoJudge, type Verdict } from './verdict';

export type JudgeOrder =
  | { notes: SoundingNote[] }
  /** The video went elsewhere: what was heard before is forgotten. */
  | { restart: true }
  | { frames: (HeardFrame & { level: number })[] }
  /** Asks for a verdict. `over` means that nothing more will be heard. */
  | { over: boolean };

let judge: VideoJudge | null = null;

self.onmessage = ({ data }: MessageEvent<JudgeOrder>) => {
  if ('notes' in data) judge = new VideoJudge(data.notes);
  else if ('restart' in data) judge?.restart();
  else if ('frames' in data) for (const frame of data.frames) judge?.hear(frame, frame.level);
  else if (judge) postMessage(judge.look(data.over) satisfies Verdict);
};
