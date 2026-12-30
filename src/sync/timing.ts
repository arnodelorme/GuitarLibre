/** A place of the tablature that was heard in the video. */
export interface TimePoint {
  /** Seconds of the video after bar 1. */
  at: number;
  /** Seconds of the score. */
  score: number;
}

/**
 * Arithmetic between the time of a video and the time of the tablature, in seconds.
 * The offset is the video time at which bar 1 of the tablature starts. The tempo is the number of
 * seconds of the score that pass in one second of the video: above 1, the recording is faster.
 * With points, the time runs straight from bar 1 to the first one and from each to the next, and
 * the tempo only counts after the last one.
 */
export function videoToScore(videoSeconds: number, offset: number, tempo = 1, points: readonly TimePoint[] = []): number {
  const at = videoSeconds - offset;
  const next = points.findIndex((point) => point.at >= at);
  const before = points[(next < 0 ? points.length : next) - 1] ?? { at: 0, score: 0 };
  const speed = next < 0 ? tempo : (points[next].score - before.score) / (points[next].at - before.at);
  return Math.max(0, before.score + (at - before.at) * speed);
}

export function scoreToVideo(scoreSeconds: number, offset: number, tempo = 1, points: readonly TimePoint[] = []): number {
  const next = points.findIndex((point) => point.score >= scoreSeconds);
  const before = points[(next < 0 ? points.length : next) - 1] ?? { at: 0, score: 0 };
  const speed = next < 0 ? tempo : (points[next].score - before.score) / (points[next].at - before.at);
  return Math.max(0, before.at + (scoreSeconds - before.score) / speed + offset);
}

export const MAX_OFFSET_SECONDS = 3600;

/** An offset rounded to the hundredth of a second, within one hour either way. */
export function normalizeOffset(seconds: number): number {
  if (!Number.isFinite(seconds)) return 0;
  const limited = Math.min(MAX_OFFSET_SECONDS, Math.max(-MAX_OFFSET_SECONDS, seconds));
  return Math.round(limited * 100) / 100 || 0;
}

/** The tempo of a recording against its tablature, within the half and the double. */
export function normalizeTempo(tempo: number): number {
  if (!Number.isFinite(tempo)) return 1;
  return Math.round(Math.min(2, Math.max(0.5, tempo)) * 10_000) / 10_000;
}

/** Points kept for a video. */
export const MAX_POINTS = 400;

/** Points in order, to the thousandth of a second. Those that do not go forward are left out. */
export function normalizePoints(points: readonly TimePoint[]): TimePoint[] {
  const kept: TimePoint[] = [];
  let last: TimePoint = { at: 0, score: 0 };
  for (const point of points) {
    const next = { at: Math.round(point.at * 1000) / 1000, score: Math.round(point.score * 1000) / 1000 };
    if (next.at > last.at && next.score > last.score) kept.push((last = next));
  }
  return kept;
}

/** The allowed rate closest to the wanted one. The slower one wins a tie. */
export function nearestRate(wanted: number, allowed: readonly number[]): number {
  let best = 1;
  let distance = Infinity;
  for (const rate of [...allowed].sort((a, b) => a - b)) {
    if (Math.abs(rate - wanted) < distance - 1e-9) {
      best = rate;
      distance = Math.abs(rate - wanted);
    }
  }
  return best;
}

/** How long to wait for a video to reach the place it was sent to. */
const SEEK_PATIENCE_MS = 2000;
const SEEK_TOLERANCE_S = 0.6;
/** The longest time a video is assumed to go on between two reports of its position. */
const MAX_GUESS_MS = 1000;
/** A report this little behind the guess is a rounding of the player, not a move. */
const JITTER_S = 0.3;

/**
 * Turns the coarse position reports of a video player into a steady clock.
 * It fills the time between two reports, and ignores the old position still reported just after
 * a seek.
 */
export class VideoClock {
  private reported = -1;
  private reportedAt = 0;
  private last = -1;
  private target: number | null = null;
  private targetAt = 0;

  /** The video was sent to a new position. */
  seek(target: number, now: number): void {
    this.target = target;
    this.targetAt = now;
    this.last = -1;
    this.reported = -1;
  }

  /** The best estimate of the position now, or null while a seek is under way. */
  read(position: number, now: number, rate: number, playing: boolean): number | null {
    if (this.target !== null) {
      const arrived = Math.abs(position - this.target) <= SEEK_TOLERANCE_S;
      if (!arrived && now - this.targetAt < SEEK_PATIENCE_MS) return null;
      this.target = null;
    }
    if (position !== this.reported) {
      this.reported = position;
      this.reportedAt = now;
    }
    if (!playing) {
      this.last = position;
      return position;
    }
    const guess = position + (Math.min(now - this.reportedAt, MAX_GUESS_MS) / 1000) * rate;
    const steady = this.last > guess && this.last - guess < JITTER_S ? this.last : guess;
    this.last = steady;
    return steady;
  }
}
