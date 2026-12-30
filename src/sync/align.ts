import { PARTS } from '../audio/chroma';
import type { SoundingNote } from '../notation/expected';

/** One moment of what was heard. */
export interface HeardFrame {
  /** Seconds of the video. */
  time: number;
  parts: ArrayLike<number>;
}

/** Where the tablature fits best on the video, and how well. */
export interface Fit {
  /** Video time, in seconds, at which bar 1 starts. */
  offset: number;
  /** Seconds of the score that pass in one second of the video. Above 1, the recording is faster. */
  tempo: number;
  /** How alike the changes of notes are, from −1 to 1. */
  likeness: number;
  /** Seconds of the video that were compared. */
  overlap: number;
  /** The best tempo is the slowest or the fastest tried, so the true one may lie beyond. */
  edge: boolean;
  /** The strength of the best place, over the strength of the best place in a wrong key. */
  lead: number;
  /** Semitones to add to the tablature for the best fit of all, 0 when it fits as written. */
  shift: number;
  /** `lead` for the tablature moved by `shift`. */
  shiftLead: number;
}

export const NAMES = 12;
/** Length of a step of the first search, in seconds. */
const STEP = 0.2;
const FINE = 0.02;
/** The recording may be this much slower or faster than the tablature. */
const TEMPO_RANGE = 0.096;
const TEMPO_STEP = 0.006;
/** The video may start this long after bar 1. */
const EARLIEST = -5;
/** Seconds that must be compared, whatever the place. */
const LEAST_OVERLAP = 10;

type Grid = Float32Array;

interface Played {
  grid: Grid;
  steps: number;
  sums: Sums;
}

/** What the tablature should sound like: the strength of each note name every 0.02 seconds of the score. */
export class ExpectedSound {
  readonly seconds: number;
  readonly grid: Grid;
  readonly steps: number;
  private readonly played = new Map<number, Played>();

  constructor(notes: readonly SoundingNote[]) {
    this.seconds = notes.reduce((last, note) => Math.max(last, Math.min(note.end, note.time + 4)), 0);
    this.steps = Math.ceil(this.seconds / FINE) + 1;
    const raw = new Float32Array(this.steps * NAMES);
    for (const { time, end, midi } of notes) {
      const from = Math.round(time / FINE);
      const to = Math.min(this.steps, Math.round(Math.min(Math.max(end, time + 0.1), time + 4) / FINE));
      const name = ((Math.round(midi) % NAMES) + NAMES) % NAMES;
      for (let i = from; i < to; i++) {
        // A plucked string dies away. Its third and fifth harmonics have other names.
        const force = Math.exp((from - i) * FINE * 0.7);
        raw[i * NAMES + name] += force;
        raw[i * NAMES + ((name + 7) % NAMES)] += force * 0.3;
        raw[i * NAMES + ((name + 4) % NAMES)] += force * 0.12;
      }
    }
    for (let i = 0; i < raw.length; i++) raw[i] = Math.sqrt(raw[i]);
    this.grid = smooth(raw, this.steps);
    level(this.grid, 0.1);
  }

  /** The score as a video at this tempo would play it, one step after the other. Kept, since it is asked for at each look. */
  at(tempo: number): Played {
    let played = this.played.get(tempo);
    if (!played) {
      const steps = Math.floor(this.seconds / tempo / STEP);
      const grid = new Float32Array(steps * NAMES);
      for (let i = 0; i < steps; i++) {
        const at = Math.min(this.steps - 1, Math.round(((i + 0.5) * STEP * tempo) / FINE)) * NAMES;
        grid.set(this.grid.subarray(at, at + NAMES), i * NAMES);
      }
      played = { grid, steps, sums: sums(grid) };
      this.played.set(tempo, played);
    }
    return played;
  }
}

/** Spreads each moment as the window of the analysis does. */
function smooth(raw: Grid, steps: number): Grid {
  const reach = 3;
  const weights = Array.from({ length: 2 * reach + 1 }, (_, i) => 0.5 + 0.5 * Math.cos((Math.PI * (i - reach)) / (reach + 1)));
  const total = weights.reduce((a, b) => a + b);
  const out = new Float32Array(raw.length);
  for (let i = 0; i < steps; i++) {
    for (let j = -reach; j <= reach; j++) {
      if (i + j < 0 || i + j >= steps) continue;
      for (let c = 0; c < NAMES; c++) out[i * NAMES + c] += (raw[(i + j) * NAMES + c] * weights[j + reach]) / total;
    }
  }
  return out;
}

/** Makes loud and quiet moments alike, but leaves silence silent. */
function level(grid: Grid, floor: number) {
  const norms: number[] = [];
  for (let i = 0; i < grid.length; i += NAMES) norms.push(Math.hypot(...grid.subarray(i, i + NAMES)));
  const loud = [...norms].sort((a, b) => a - b)[Math.floor(norms.length * 0.95)] ?? 0;
  norms.forEach((norm, i) => {
    for (let c = 0; c < NAMES; c++) grid[i * NAMES + c] /= norm + floor * loud + 1e-9;
  });
}

/** Brings the parts of the octave to 12 names, after finding how far the recording is out of tune. */
export function toNames(frames: readonly HeardFrame[], step: number, from: number, steps: number): Grid {
  const each = PARTS / NAMES;
  const totals = new Array<number>(each).fill(0);
  for (const { parts } of frames) for (let i = 0; i < PARTS; i++) totals[i % each] += parts[i];
  const center = totals.indexOf(Math.max(...totals));
  // 0 is in tune, 1 a third of a semitone high, 2 as much low.
  const move = center === 2 ? -1 : center;
  const grid = new Float32Array(steps * NAMES);
  const counts = new Float32Array(steps);
  for (const { time, parts } of frames) {
    const i = Math.floor((time - from) / step);
    if (i < 0 || i >= steps) continue;
    counts[i]++;
    for (let p = 0; p < PARTS; p++) grid[i * NAMES + (Math.round((p - move + PARTS) / each) % NAMES)] += parts[p];
  }
  for (let i = 0; i < steps; i++) if (counts[i] > 0) for (let c = 0; c < NAMES; c++) grid[i * NAMES + c] /= counts[i];
  level(grid, 0.1);
  return grid;
}

/** Running sums, so that the mean and the spread of any stretch come at once. */
interface Sums {
  first: Float64Array;
  second: Float64Array;
}

function sums(grid: Grid): Sums {
  const first = new Float64Array(grid.length + NAMES);
  const second = new Float64Array(grid.length + NAMES);
  for (let i = 0; i < grid.length; i++) {
    first[i + NAMES] = first[i] + grid[i];
    second[i + NAMES] = second[i] + grid[i] ** 2;
  }
  return { first, second };
}

interface Place {
  offset: number;
  tempo: number;
  likeness: number;
  overlap: number;
  strength: number;
}

/** Correlation of the changes of each note name: what stays the same all along, such as the key, does not count. */
function compare(heard: Grid, h: Sums, wanted: Grid, w: Sums, hStart: number, wStart: number, count: number): number {
  let together = 0;
  const a = hStart * NAMES;
  const b = wStart * NAMES;
  for (let i = 0; i < count * NAMES; i++) together += heard[a + i] * wanted[b + i];
  let spreadH = 0;
  let spreadW = 0;
  for (let c = 0; c < NAMES; c++) {
    const end = count * NAMES + c;
    const meanH = h.first[a + end] - h.first[a + c];
    const meanW = w.first[b + end] - w.first[b + c];
    together -= (meanH * meanW) / count;
    spreadH += h.second[a + end] - h.second[a + c] - meanH ** 2 / count;
    spreadW += w.second[b + end] - w.second[b + c] - meanW ** 2 / count;
  }
  return spreadH > 1e-6 && spreadW > 1e-6 ? together / Math.sqrt(spreadH * spreadW) : 0;
}

/** Longer stretches that are as much alike say more. */
const strengthOf = (likeness: number, overlap: number) => Math.atanh(Math.min(0.999, Math.max(-0.999, likeness))) * Math.sqrt(overlap);

/** Moves every note name down, which compares the sound with the score moved up. */
function lowered(grid: Grid, semitones: number): Grid {
  const out = new Float32Array(grid.length);
  for (let i = 0; i < grid.length; i += NAMES) for (let c = 0; c < NAMES; c++) out[i + c] = grid[i + ((c + semitones) % NAMES)];
  return out;
}

function tempos(center: number, range: number, step: number): number[] {
  const count = Math.round(range / step);
  return Array.from({ length: 2 * count + 1 }, (_, i) => center + (i - count) * step);
}

/**
 * Finds where the tablature fits on what was heard. All places and tempos are tried, in the written
 * key and in the 11 others. The wrong keys tell how good a fit is by chance.
 *
 * Null when too little was heard, or when the written key is less alike than `worth`, which spares
 * the work on the other keys.
 */
export function align(frames: readonly HeardFrame[], expected: ExpectedSound, worth = -1): Fit | null {
  if (frames.length === 0) return null;
  const from = frames[0].time;
  const until = frames[frames.length - 1].time;
  const steps = Math.floor((until - from) / STEP);
  const least = Math.min(LEAST_OVERLAP, expected.seconds * 0.7);
  if (steps * STEP < least) return null;
  const names = toNames(frames, STEP, from, steps);

  const byShift: Place[] = [];
  for (let shift = 0; shift < NAMES; shift++) {
    const heard = lowered(names, shift);
    const h = sums(heard);
    let best: Place = { offset: 0, tempo: 1, likeness: 0, overlap: 0, strength: -Infinity };
    for (const tempo of tempos(1, TEMPO_RANGE, TEMPO_STEP)) {
      const { grid: wanted, sums: w, steps: length } = expected.at(tempo);
      for (let place = Math.ceil((EARLIEST - from) / STEP); place < steps; place++) {
        const hStart = Math.max(0, place);
        const wStart = hStart - place;
        const count = Math.min(steps - hStart, length - wStart);
        if (count * STEP < least) continue;
        const likeness = compare(heard, h, wanted, w, hStart, wStart, count);
        const strength = strengthOf(likeness, count * STEP);
        if (strength > best.strength) best = { offset: from + place * STEP, tempo, likeness, overlap: count * STEP, strength };
      }
    }
    if (shift === 0 && (best.strength === -Infinity || best.likeness < worth)) return null;
    byShift.push(best);
  }
  const best = byShift[0];
  const over = (one: Place, others: Place[]) => one.strength / Math.max(0.1, ...others.map((other) => other.strength));
  const shift = byShift.indexOf(byShift.reduce((a, b) => (b.strength > a.strength ? b : a)));
  const { offset, tempo } = refine(frames, expected, best);
  return {
    offset,
    tempo,
    likeness: best.likeness,
    overlap: best.overlap,
    edge: Math.abs(best.tempo - 1) > TEMPO_RANGE - TEMPO_STEP / 2,
    lead: over(best, byShift.slice(1)),
    shift: shift > 6 ? shift - 12 : shift,
    shiftLead: over(
      byShift[shift],
      byShift.filter((_, i) => i !== shift),
    ),
  };
}

/** Looks again around the best place, frame by frame, with the score read between its steps. */
function refine(frames: readonly HeardFrame[], expected: ExpectedSound, coarse: Place): { offset: number; tempo: number } {
  const step = 0.04;
  const from = Math.max(frames[0].time, coarse.offset);
  const steps = Math.round(coarse.overlap / step);
  // One row for each frame: the times of the frames are kept as they are.
  const used = frames.filter((frame) => frame.time >= from && frame.time < from + steps * step);
  const names = toNames(
    used.map((frame, i) => ({ time: i + 0.5, parts: frame.parts })),
    1,
    0,
    used.length,
  );
  const h = sums(names);
  const middle = from + coarse.overlap / 2;
  /** Score time in the middle of the stretch, which hardly depends on the tempo. */
  const anchor = (middle - coarse.offset) * coarse.tempo;
  const row = new Float32Array(used.length * NAMES);
  const measure = (at: number, tempo: number) => {
    used.forEach((frame, i) => {
      const place = (at + (frame.time - middle) * tempo) / FINE;
      const low = Math.floor(place);
      const part = place - low;
      for (let c = 0; c < NAMES; c++) {
        const a = low >= 0 && low < expected.steps ? expected.grid[low * NAMES + c] : 0;
        const b = low + 1 >= 0 && low + 1 < expected.steps ? expected.grid[(low + 1) * NAMES + c] : 0;
        row[i * NAMES + c] = a + (b - a) * part;
      }
    });
    return compare(names, h, row, sums(row), 0, 0, used.length);
  };
  let best = { at: anchor, tempo: coarse.tempo, likeness: -1 };
  for (const [width, grain, tempoWidth, tempoGrain] of [
    [0.16, 0.04, 0.004, 0.001],
    [0.03, 0.01, 0.0008, 0.0002],
  ]) {
    const center = best;
    for (const at of tempos(center.at, width, grain)) {
      for (const tempo of tempos(center.tempo, tempoWidth, tempoGrain)) {
        const likeness = measure(at, tempo);
        if (likeness > best.likeness) best = { at, tempo, likeness };
      }
    }
  }
  return { offset: middle - best.at / best.tempo, tempo: best.tempo };
}
