import { align, ExpectedSound, type Fit, type HeardFrame } from './align';
import { settle } from './follow';
import type { TimePoint } from './timing';
import type { SoundingNote } from '../notation/expected';

export type Verdict =
  /** Not enough was heard yet. */
  | { kind: 'listening' }
  /** The tablature fits, and here is where. */
  | { kind: 'match'; offset: number; tempo: number; points: readonly TimePoint[] }
  /** The notes do not fit anywhere, or only in another key (semitones to add to the tablature). */
  | { kind: 'mismatch'; shift: number }
  /** Neither can be said. The best guess is given, if there is one. */
  | { kind: 'unsure'; offset: number | null; tempo: number }
  | { kind: 'silent' };

/** Longest time listened to, in seconds. Bar 1 may come up to 60 seconds after the start of the video. */
export const LONGEST = 90;
/** Seconds between two looks at what was heard. */
export const LOOK_EVERY = 4;
/**
 * Seconds of the tablature that must have been heard before a match is believed. The start is known
 * after 14, but the tempo can still be wrong by 2.5% then, and by 0.32% after 26.
 */
export const ENOUGH = 26;
/** The share of a shorter tablature that is enough, while the video plays and when it is over. */
const SHORT = 0.9;
const SHORT_AT_END = 0.7;
/** A fit must be this much stronger than the best fit in a wrong key. By chance it stays near 1. */
const SURE = 1.8;
const LIKELY = 0.25;
/** Under this, the written key does no better than the wrong ones. */
const CHANCE = 1.35;
/** Two looks in a row must agree this closely, in seconds and in tempo. */
const AGREE = 0.3;
const AGREE_TEMPO = 0.005;
/** Quieter than this, in dB, is silence. */
const SILENCE = -65;

/** Compares what is heard of a video with the tablature, while it plays. */
export class VideoJudge {
  private readonly expected: ExpectedSound;
  private frames: HeardFrame[] = [];
  private sounding = 0;
  private last: Fit | null = null;

  constructor(notes: readonly SoundingNote[]) {
    this.expected = new ExpectedSound(notes);
  }

  restart() {
    this.frames = [];
    this.sounding = 0;
    this.last = null;
  }

  hear(frame: HeardFrame, level: number) {
    const before = this.frames[this.frames.length - 1];
    // The video went back or stood still: only what moves on is kept.
    if (before && frame.time <= before.time) return;
    if (level > SILENCE) this.sounding++;
    this.frames.push(frame);
  }

  /** What can be said now. `over` means that nothing more will be heard. */
  look(over: boolean): Verdict {
    if (over && this.sounding < Math.max(20, this.frames.length * 0.05)) return { kind: 'silent' };
    const fit = this.sounding < 20 ? null : align(this.frames, this.expected, over ? -1 : LIKELY);
    const before = this.last;
    this.last = fit;
    if (!fit) return over ? { kind: 'unsure', offset: null, tempo: 1 } : { kind: 'listening' };
    const { offset, tempo, likeness, overlap, edge, lead, shift, shiftLead } = fit;
    const sure = !edge && lead >= SURE && likeness >= LIKELY && overlap >= Math.min(ENOUGH, this.expected.seconds * (over ? SHORT_AT_END : SHORT));
    const steady = over || (before !== null && Math.abs(before.offset - offset) < AGREE && Math.abs(before.tempo - tempo) < AGREE_TEMPO);
    if (sure && steady) return { kind: 'match', ...settle(this.frames, this.expected, { offset, tempo, points: [] }) };
    if (!over) return { kind: 'listening' };
    if (shift !== 0 && shiftLead >= SURE) return { kind: 'mismatch', shift };
    return lead < CHANCE ? { kind: 'mismatch', shift: 0 } : { kind: 'unsure', offset, tempo };
  }
}
