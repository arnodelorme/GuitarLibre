import { median } from './pitch';

/** Times of the clicks, in seconds. Uneven gaps leave only one way to match them. */
export const CLICKS = [0, 0.5, 1.12, 1.55, 2.27, 2.75, 3.41, 3.84];
const CLICK_HERTZ = 1500;
const CLICK_SECONDS = 0.012;
export const LONGEST_DELAY = 0.6;
const SPREAD = 0.012;
const ENOUGH = 6;

/** Plays the clicks and returns the time of the first, on the clock of the context. */
export function playClicks(context: AudioContext): number {
  const start = context.currentTime + 0.4;
  for (const click of CLICKS) {
    const tone = new OscillatorNode(context, { type: 'square', frequency: CLICK_HERTZ });
    const gain = new GainNode(context, { gain: 0.5 });
    tone.connect(gain).connect(context.destination);
    tone.start(start + click);
    tone.stop(start + click + CLICK_SECONDS);
  }
  return start;
}

/**
 * The time between a click and its return through the input, in seconds, or null when the clicks
 * were not heard. `heard` holds the times of all sounds, other noises included.
 */
export function findDelay(start: number, heard: readonly number[]): number | null {
  let best: number[] = [];
  const delays = heard.flatMap((time) => CLICKS.map((click) => time - start - click)).filter((delay) => delay >= 0 && delay <= LONGEST_DELAY);
  for (const guess of delays) {
    const near = CLICKS.flatMap((click) => {
      const gaps = heard.map((time) => time - start - click).filter((delay) => Math.abs(delay - guess) <= SPREAD);
      return gaps.length > 0 ? [gaps.reduce((a, b) => (Math.abs(b - guess) < Math.abs(a - guess) ? b : a))] : [];
    });
    if (near.length > best.length) best = near;
  }
  return best.length >= ENOUGH ? median(best) : null;
}
