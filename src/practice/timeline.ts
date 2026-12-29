/** The first report of a stretch comes up to two steps of the player late, in seconds. */
const FIRST_REPORT = 0.13;

/**
 * Where a stretch really began, in seconds of the score, from its first report. After a turn of
 * the loop it is the start of the loop, even when a busy page got the report late.
 */
export function startOfPass(firstReport: number, loopStart: number | null, speed: number): number {
  if (loopStart !== null && firstReport >= loopStart && firstReport - loopStart < 0.5 * speed) return loopStart;
  return firstReport - FIRST_REPORT * speed;
}

interface Point {
  /** Page time in seconds. */
  at: number;
  /** Score time in seconds. */
  score: number;
  speed: number;
}

/** One stretch of playing without a jump. */
interface Stretch {
  id: number;
  points: Point[];
}

export interface Place {
  stretch: number;
  /** Where the stretch began, and where the music is, in seconds of the score. */
  start: number;
  score: number;
}

/** Position reports around a moment that are compared, in seconds. A busy page gets some 0.4 s late. */
const AROUND = 2.5;
/** Time given to a new stretch before it is trusted, in seconds. */
const SETTLE = 0.3;
const KEPT = 10;

/**
 * Says where the music was at any moment of the last seconds. The player reports its position in
 * steps, and a busy page gets them late but never early, so the most advanced report is trusted.
 */
export class Timeline {
  private stretches: Stretch[] = [];
  private nextId = 0;

  /** Forgets everything, for a new start. */
  clear() {
    this.stretches = [];
  }

  report(at: number, score: number, speed: number) {
    const stretch = this.stretches.at(-1);
    const last = stretch?.points.at(-1);
    if (stretch && last) {
      const moved = score - last.score;
      if (moved === 0 && stretch.points.length === 1) {
        // The count-in: the music has not left yet.
        last.at = at;
        return;
      }
      const jumped = moved < -0.02 || moved > (at - last.at) * speed + 0.35;
      if (!jumped) {
        stretch.points.push({ at, score, speed });
        if (stretch.points[0].at < at - KEPT - 5) stretch.points = stretch.points.filter((point) => point.at > at - KEPT);
        return;
      }
    }
    this.stretches = [...this.stretches.slice(-2), { id: this.nextId++, points: [{ at, score, speed }] }];
  }

  /** True while the last stretch has too few reports to be placed well. */
  young(now: number): boolean {
    const points = this.stretches.at(-1)?.points ?? [];
    return points.length < 3 || now - points[1].at < SETTLE;
  }

  /** The stretch that was playing at this page time, and the time in the score. */
  find(at: number): Place | null {
    let index = this.stretches.length - 1;
    while (index > 0 && this.stretches[index].points[0].at > at) index--;
    const stretch = this.stretches[index];
    // A single report is the start of a count-in, or of a stretch that has just begun.
    if (!stretch || stretch.points.length < 2) return null;
    const { points } = stretch;
    const moment = Math.min(Math.max(at, points[0].at), points[points.length - 1].at);
    const near = points.filter((point) => Math.abs(point.at - moment) <= AROUND);
    const { speed } = near.reduce((a, b) => (Math.abs(b.at - moment) < Math.abs(a.at - moment) ? b : a));
    // The first report may be old: the music stood still until then.
    const used = near.length > 1 ? near.filter((point) => point !== points[0]) : near;
    const lead = Math.max(...used.filter((point) => point.speed === speed).map((point) => point.score - speed * point.at));
    return { stretch: stretch.id, start: points[0].score, score: lead + speed * at };
  }

  /** The same, for a sound made just before this stretch began. */
  findIn(id: number, at: number): number | null {
    const stretch = this.stretches.find((one) => one.id === id);
    if (!stretch || stretch.points.length < 2) return null;
    const place = this.find(Math.max(at, stretch.points[0].at));
    return place?.stretch === id ? place.score - Math.max(0, stretch.points[0].at - at) * stretch.points[0].speed : null;
  }
}
