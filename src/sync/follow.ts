import { type ExpectedSound, type HeardFrame, NAMES, toNames } from './align';
import { MAX_POINTS, normalizeOffset, normalizePoints, normalizeTempo, type TimePoint, videoToScore } from './timing';
import type { Timing } from './videoSession';

/** Seconds of the video compared at each look. */
const WINDOW = 24;
/** The least that is compared, after a start or a jump. */
const LEAST = 16;
/** A note begins when it is stronger than this many frames before, some 0.09 s, and that counts this much more. */
const RISE = 2;
const ATTACK = 2;
/** Seconds between two looks. */
export const FOLLOW_EVERY = 4;
const FINE = 0.02;
const GRAIN = 0.04;
/** The place is looked for this far around the expected one, in seconds, and farther away from the last point. */
const REACH = 0.6;
const REACH_GROWTH = 0.008;
const WIDEST = 3;
/** Speeds tried at each look, as a share of the known one: the line-up may have it wrong, and the recording moves. */
const BENDS = [-0.015, -0.01, -0.005, 0, 0.005, 0.01, 0.015];
/**
 * A band keeps its tempo. A place or a speed that is this far from the expected one loses `PULL` of
 * likeness, and four times as much at twice the distance. Farther from the last point, the place is freer.
 */
const PULL = 0.02;
const USUAL_MOVE = 0.15;
const MOVE_GROWTH = 0.004;
const USUAL_BEND = 0.01;
/** How much of the difference is believed at once. */
const TRUST = 0.7;
/** A place must be this much alike, and this much more than any other place or key nearby. */
const LIKELY = 0.2;
const SURE = 1.25;
/** A correction larger than this, in seconds, must be found twice in a row. */
const LEAP = 0.25;
const AGREE = 0.12;
/** Seconds of the video between two points that are kept. */
const APART = 3;
/** The speed after the last point comes from the points of this many seconds before it. */
const MEMORY = 40;
/** Under this, the speed found by the line-up is better known. */
const SPAN = 24;
/** Bar 1 itself is placed again from the points of the first seconds, when there are enough of them. */
const OPENING = 30;
const OPENING_POINTS = 3;
/** Bar 1 is not moved farther than this, in seconds. */
const OPENING_MOVE = 0.4;
/** Local speeds outside of this share of the general one are mistakes. */
const BEND = 0.03;

export interface Look {
  /** The place was sure enough to be kept. */
  sure: boolean;
  /** Seconds of the score that were compared, in the middle of the window. */
  score: number;
  /** The timing after this look. */
  timing: Timing;
}

/** How alike a stretch of sound and the score are, for any place of the score. */
class Stretch {
  private readonly names: Float32Array;
  private readonly spread: number;
  private readonly row: Float32Array;
  private readonly frames: readonly HeardFrame[];
  private readonly expected: ExpectedSound;

  constructor(frames: readonly HeardFrame[], expected: ExpectedSound) {
    this.frames = frames;
    this.expected = expected;
    this.names = toNames(
      frames.map(({ parts }, i) => ({ time: i + 0.5, parts })),
      1,
      0,
      frames.length,
    );
    sharpen(this.names);
    this.spread = center(this.names);
    this.row = new Float32Array(this.names.length);
  }

  /** `at` gives the time of the score for a time of the video. One correlation for each key, the written one first. */
  compare(at: (time: number) => number, keys: number): number[] {
    const { frames, expected, names, row } = this;
    row.fill(0);
    frames.forEach(({ time }, i) => {
      const place = Math.round(at(time) / FINE);
      if (place >= 0 && place < expected.steps) for (let c = 0; c < NAMES; c++) row[i * NAMES + c] = expected.grid[place * NAMES + c];
    });
    sharpen(row);
    const spread = center(row);
    return Array.from({ length: keys }, (_, key) => {
      let together = 0;
      for (let i = 0; i < row.length; i += NAMES) for (let c = 0; c < NAMES; c++) together += names[i + ((c + key) % NAMES)] * row[i + c];
      return this.spread > 1e-6 && spread > 1e-6 ? together / Math.sqrt(this.spread * spread) : 0;
    });
  }
}

/** The place of the highest value, read between the steps with a parabola. */
function peakOf(values: readonly number[], step: number, first: number): number {
  const best = values.indexOf(Math.max(...values));
  const [a, b, c] = [values[best - 1], values[best], values[best + 1]];
  const between = a !== undefined && c !== undefined && a + c < 2 * b ? (0.5 * (a - c)) / (a - 2 * b + c) : 0;
  return first + (best + between) * step;
}

/** Adds weight to the notes that begin, since they tell the time better than those that last. */
function sharpen(grid: Float32Array) {
  for (let i = grid.length - 1; i >= RISE * NAMES; i--) grid[i] += ATTACK * Math.max(0, grid[i] - grid[i - RISE * NAMES]);
}

/** Takes the average of each note name out, and gives the sum of the squares that is left. */
function center(grid: Float32Array): number {
  const count = grid.length / NAMES;
  let sum = 0;
  for (let c = 0; c < NAMES; c++) {
    let mean = 0;
    for (let i = c; i < grid.length; i += NAMES) mean += grid[i] / count;
    for (let i = c; i < grid.length; i += NAMES) sum += (grid[i] -= mean) ** 2;
  }
  return sum;
}

/**
 * Goes on listening after the line-up, and corrects the time while the song plays. Each look fits
 * the last seconds around the place where they are expected, and keeps a point when it is sure.
 */
export class Follower {
  private readonly expected: ExpectedSound;
  private timing: Timing;
  private frames: HeardFrame[] = [];
  private leap: number | null = null;
  /** Seconds of the video, for the points found since the last jump. They do not replace one another. */
  private fresh: number[] = [];

  constructor(expected: ExpectedSound, timing: Timing) {
    this.expected = expected;
    this.timing = timing;
  }

  /** The video went elsewhere. */
  restart() {
    this.frames = [];
    this.fresh = [];
    this.leap = null;
  }

  hear(frame: HeardFrame) {
    const before = this.frames.at(-1);
    if (before && frame.time <= before.time) return;
    this.frames.push(frame);
    if (this.frames[0].time < frame.time - WINDOW - 1) this.frames = this.frames.filter(({ time }) => time > frame.time - WINDOW);
  }

  /** Null when there is too little to compare, or no music is written here. */
  look(): Look | null {
    const { offset, tempo, points } = this.timing;
    const place = (time: number) => (time < offset ? (time - offset) * tempo : videoToScore(time, offset, tempo, points));
    const used = this.frames.filter(({ time }) => place(time) >= 0 && place(time) <= this.expected.seconds);
    if (used.length < 100 || used[used.length - 1].time - used[0].time < LEAST) return null;
    const [from, until] = [used[0].time, used[used.length - 1].time];
    const middle = (from + until) / 2;
    // A straight line: a mistaken point must not bend the stretches that come after it.
    const speed = (place(until) - place(from)) / (until - from);
    const expectedAt = place(middle);
    const near = Math.min(middle - offset, ...points.map(({ at }) => Math.abs(at + offset - middle)));
    const reach = Math.min(WIDEST, REACH + near * REACH_GROWTH);
    const stretch = new Stretch(used, this.expected);
    const steps = Math.round(reach / GRAIN);
    const usual = USUAL_MOVE + near * MOVE_GROWTH;
    const strain = (i: number, bend: number) => PULL * (((i * GRAIN) / usual) ** 2 + (bend / USUAL_BEND) ** 2);
    const at = (i: number, bend: number) => (time: number) => expectedAt + i * GRAIN + (time - middle) * speed * (1 + bend);
    let own: number[] = [];
    let rival = 0.05;
    for (let i = -steps; i <= steps; i++) {
      const [written, ...others] = stretch.compare(at(i, 0), i % 2 === 0 ? NAMES : 1);
      own.push(written);
      rival = Math.max(rival, ...others);
    }
    // Place and speed are searched together, since a wrong speed also moves the place that seems best.
    let top = 0;
    let highest = -1;
    for (const bend of BENDS) {
      for (let i = -steps; i <= steps; i += 2) {
        const value = (bend === 0 ? own[i + steps] : stretch.compare(at(i, bend), 1)[0]) - strain(i, bend);
        if (value > highest) [top, highest] = [i, value];
      }
    }
    const bends = BENDS.map((bend) => stretch.compare(at(top, bend), 1)[0] - strain(top, bend));
    const bend = peakOf(bends, BENDS[1] - BENDS[0], BENDS[0]);
    if (Math.abs(bend) > 0.001) own = own.map((_, i) => stretch.compare(at(i - steps, bend), 1)[0]);
    const likely = own.map((value, i) => value - strain(i - steps, bend));
    const best = likely.indexOf(Math.max(...likely));
    // Another peak away from the best one is another place that may be the right one.
    own.forEach((value, i) => {
      const peak = value >= (own[i - 1] ?? -1) && value >= (own[i + 1] ?? -1);
      if (peak && Math.abs(i - best) * GRAIN > 0.4) rival = Math.max(rival, value);
    });
    const inside = best > 0 && best < own.length - 1;
    const move = peakOf(likely, GRAIN, -steps * GRAIN);
    const score = expectedAt + move;
    const alike = inside && own[best] >= LIKELY && Math.atanh(Math.min(0.99, own[best])) >= SURE * Math.atanh(Math.min(0.99, rival));
    const steady = Math.abs(move) < LEAP || (this.leap !== null && Math.abs(this.leap - move) < AGREE);
    this.leap = alike ? move : null;
    const sure = alike && steady && this.keep({ at: middle - offset, score }, speed * (1 + bend));
    return { sure, score, timing: this.timing };
  }

  /** Adds a point, in place of older ones close to it. False when it cannot be true. */
  private keep(point: TimePoint, speed: number): boolean {
    const { offset, tempo } = this.timing;
    const time = offset + point.at;
    const believed = tempo + (speed - tempo) * TRUST;
    if (this.fresh.some((other) => Math.abs(other - time) < APART)) {
      this.timing = { ...this.timing, tempo: normalizeTempo(speedAfter(this.timing.points, believed)) };
      return true;
    }
    const points = [...this.timing.points.filter(({ at }) => Math.abs(at - point.at) >= APART), point].sort((a, b) => a.at - b.at).slice(-MAX_POINTS);
    const all = [{ at: 0, score: 0 }, ...points];
    for (let i = 1; i < all.length; i++) {
      const apart = all[i].at - all[i - 1].at;
      // Two close points may differ by the grain of the search.
      if (Math.abs((all[i].score - all[i - 1].score) - apart * tempo) > apart * BEND + 0.1) return false;
    }
    this.fresh.push(time);
    const moved = normalizeOffset(offset + startFrom(points)) - offset;
    this.timing = {
      offset: normalizeOffset(offset + moved),
      tempo: normalizeTempo(speedAfter(points, believed)),
      points: normalizePoints(points.map(({ at, score }) => ({ at: at - moved, score }))),
    };
    return true;
  }
}

/** Goes through what was already heard, from bar 1 on, and gives the timing that comes out. */
export function settle(frames: readonly HeardFrame[], expected: ExpectedSound, timing: Timing): Timing {
  const follower = new Follower(expected, timing);
  let settled = timing;
  let next = 0;
  for (const frame of frames) {
    follower.hear(frame);
    if (frame.time < Math.max(next, timing.offset)) continue;
    next = frame.time + FOLLOW_EVERY / 2;
    settled = follower.look()?.timing ?? settled;
  }
  return settled;
}

/** The straight line through some points: its slope, and where the score is 0. */
function lineThrough(points: readonly TimePoint[]): { slope: number; zero: number } {
  const mean = (values: number[]) => values.reduce((a, b) => a + b) / values.length;
  const at = mean(points.map((point) => point.at));
  const score = mean(points.map((point) => point.score));
  const slope = points.reduce((sum, point) => sum + (point.at - at) * (point.score - score), 0) / points.reduce((sum, point) => sum + (point.at - at) ** 2, 0);
  return { slope, zero: at - score / slope };
}

/** Seconds by which bar 1 must move to agree with the first points. */
function startFrom(points: readonly TimePoint[]): number {
  const first = points.filter(({ at }) => at < OPENING);
  if (first.length < OPENING_POINTS) return 0;
  const { zero } = lineThrough(first);
  return Math.abs(zero) < OPENING_MOVE ? zero : 0;
}

/** The speed at the end of the points, from a straight line through the last ones. */
function speedAfter(points: readonly TimePoint[], known: number): number {
  const last = points[points.length - 1];
  const used = points.filter(({ at }) => at >= last.at - MEMORY);
  if (last.at - used[0].at < SPAN) return known;
  return lineThrough(used).slope;
}
