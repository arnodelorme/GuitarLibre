/** The time span of one played bar, in MIDI ticks. Repeated bars appear once per pass. */
export interface BarSpan {
  /** Position of the bar in the written score, from 0. */
  index: number;
  start: number;
  end: number;
}

export interface TickRange {
  startTick: number;
  endTick: number;
}

/** The written bar (from 0) that is playing at this tick. */
export function barAtTick(spans: readonly BarSpan[], tick: number): number {
  let low = 0;
  let high = spans.length - 1;
  while (low < high) {
    const middle = Math.ceil((low + high) / 2);
    if (spans[middle].start <= tick) low = middle;
    else high = middle - 1;
  }
  return spans[low]?.index ?? 0;
}

/** The ticks from the start of one written bar to the end of another, on their first pass. */
export function rangeOfBars(spans: readonly BarSpan[], first: number, last: number): TickRange | null {
  const from = spans.find((span) => span.index === Math.min(first, last));
  const to = spans.find((span) => span.index === Math.max(first, last) && span.start >= (from?.start ?? 0));
  return from && to ? { startTick: from.start, endTick: to.end } : null;
}

/** The written bars (from 0) touched by a range of ticks. */
export function barsOfRange(spans: readonly BarSpan[], range: TickRange): { first: number; last: number } {
  const a = barAtTick(spans, range.startTick);
  const b = barAtTick(spans, Math.max(range.startTick, range.endTick - 1));
  return { first: Math.min(a, b), last: Math.max(a, b) };
}
