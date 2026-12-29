import { related } from '../audio/detector';
import type { ExpectedNote } from '../notation/expected';

export type Verdict = 'right' | 'early' | 'late' | 'wrong' | 'missed' | 'unsure';

export interface Tolerance {
  /** Seconds, as heard by the player, whatever the speed. */
  timing: number;
  /** Semitones. */
  pitch: number;
}

/** What the judge goes by. The owner may change it while the music plays. */
export interface Rules extends Tolerance {
  /** Speed of the music, 1 as written. */
  speed: number;
}

export interface Heard {
  /** Seconds in the score. */
  time: number;
  midi: number | null;
  soft: boolean;
}

/** Farthest that a sound may be from the note it is compared with, in seconds. */
const REACH = 0.3;
/** Pitches a little outside of the tolerance are not called wrong. */
const DOUBT = 0.25;

/** What one sound says about one written note, apart from its timing. */
export function comparePitch(note: ExpectedNote, heard: Pick<Heard, 'midi' | 'soft'>, tolerance: number): 'right' | 'wrong' | 'unsure' {
  const { midi } = heard;
  if (midi === null) return 'unsure';
  const off = Math.max(note.low - midi, midi - note.high, 0);
  if (off <= tolerance) return 'right';
  if (heard.soft || note.crowded || off <= tolerance + DOUBT || related(midi, note.low) || related(midi, note.high)) return 'unsure';
  return 'wrong';
}

export interface Tally {
  right: number;
  offTime: number;
  wrong: number;
  missed: number;
  unsure: number;
}

/** The result of one pass through the music. */
export interface Run extends Tally {
  /** Moment of the run, in milliseconds since 1970. */
  at: number;
  track: number;
  speed: number;
  /** Bars from 0. */
  firstBar: number;
  lastBar: number;
}

/** Compares what is heard with the written notes, during one pass through the music. */
export class Judge {
  private readonly notes: readonly ExpectedNote[];
  private readonly verdicts = new Map<ExpectedNote, Verdict>();
  private readonly errors = new Map<ExpectedNote, number>();
  private readonly rules: Rules;
  private readonly onVerdict: (note: ExpectedNote, verdict: Verdict) => void;
  private next = 0;
  private heardAny = false;

  /** `notes` are those of the pass, in the order of time. */
  constructor(notes: readonly ExpectedNote[], rules: Rules, onVerdict: (note: ExpectedNote, verdict: Verdict) => void) {
    this.notes = notes;
    this.rules = rules;
    this.onVerdict = onVerdict;
  }

  /** How far from its place a note is still recognized, in seconds. Close neighbors shorten it. */
  private reach(index: number): number {
    const { time } = this.notes[index];
    const before = index > 0 ? time - this.notes[index - 1].time : Infinity;
    const after = index + 1 < this.notes.length ? this.notes[index + 1].time - time : Infinity;
    return Math.max(this.rules.timing, Math.min(REACH, (0.75 * Math.min(before, after)) / this.rules.speed));
  }

  /** Returns true when the sound is one of the written notes. */
  hear(heard: Heard): boolean {
    this.heardAny ||= heard.midi !== null;
    const near = this.notes
      .map((note, index) => ({ note, late: (heard.time - note.time) / this.rules.speed, reach: this.reach(index) }))
      .filter(({ late, reach }) => Math.abs(late) <= reach)
      .sort((a, b) => Math.abs(a.late) - Math.abs(b.late));
    const open = near.filter(({ note }) => !this.isRight(note));
    const match = open.find(({ note }) => note.single && comparePitch(note, heard, this.rules.pitch) === 'right');
    if (match) {
      this.errors.set(match.note, match.late);
      this.decide(match.note, Math.abs(match.late) <= this.rules.timing ? 'right' : match.late < 0 ? 'early' : 'late');
      return true;
    }
    // Sounds next to a chord belong to it. An extra sound next to a note already played is left alone.
    const nearest = near[0]?.note;
    if (!nearest?.single || heard.soft || this.isRight(nearest)) return false;
    const verdict = comparePitch(nearest, heard, this.rules.pitch);
    if (verdict === 'wrong' || this.verdicts.get(nearest) !== 'wrong') this.decide(nearest, verdict);
    return false;
  }

  private isRight(note: ExpectedNote): boolean {
    return ['right', 'early', 'late'].includes(this.verdicts.get(note) ?? '');
  }

  private decide(note: ExpectedNote, verdict: Verdict) {
    if (this.verdicts.get(note) === verdict) return;
    this.verdicts.set(note, verdict);
    this.onVerdict(note, verdict);
  }

  /** Nothing more will be heard before this time of the score. Notes without a sound were missed. */
  settle(time: number) {
    while (this.next < this.notes.length && this.notes[this.next].time + this.reach(this.next) * this.rules.speed < time) {
      const note = this.notes[this.next++];
      if (note.single && !this.verdicts.has(note)) this.decide(note, 'missed');
    }
  }

  /** False when no note at all was heard, for example because nobody played. */
  get played(): boolean {
    return this.heardAny;
  }

  get tally(): Tally {
    const count = (...wanted: Verdict[]) => [...this.verdicts.values()].filter((verdict) => wanted.includes(verdict)).length;
    return { right: count('right'), offTime: count('early', 'late'), wrong: count('wrong'), missed: count('missed'), unsure: count('unsure') };
  }

  /** How late the recognized notes were, in seconds. Negative means early. */
  get lateness(): number[] {
    return [...this.errors.values()];
  }
}

/** From 0 to 100, or null when nothing could be judged. A note off the beat counts for half. Uncertain notes do not count. */
export function percentOf({ right, offTime, wrong, missed }: Tally): number | null {
  const judged = right + offTime + wrong + missed;
  return judged > 0 ? Math.round((100 * (right + offTime / 2)) / judged) : null;
}
