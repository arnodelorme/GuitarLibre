const NAMES = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];

/** MIDI note number with decimals, A4 = 440 Hz = 69. */
export const midiOf = (hertz: number): number => 69 + 12 * Math.log2(hertz / 440);
export const hertzOf = (midi: number): number => 440 * 2 ** ((midi - 69) / 12);

/** “E2” for 40. */
export function nameOf(midi: number): string {
  const whole = Math.round(midi);
  return `${NAMES[((whole % 12) + 12) % 12]}${Math.floor(whole / 12) - 1}`;
}

/** Distance in cents to the nearest note, from −50 to 50. */
export const centsOff = (midi: number): number => (midi - Math.round(midi)) * 100;

export function median(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = sorted.length >> 1;
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}
