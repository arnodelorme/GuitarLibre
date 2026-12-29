/** Speeds offered with the synthesizer. A video only offers the ones of YouTube. */
export const SPEEDS: readonly number[] = Array.from({ length: 26 }, (_, index) => (25 + index * 5) / 100);
/** Speeds every YouTube video of ordinary kind offers. The player rounds to what it can do. */
export const VIDEO_SPEEDS: readonly number[] = [0.25, 0.5, 0.75, 1, 1.25, 1.5];
