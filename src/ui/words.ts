/** “3:07”, or “1:02:03”. */
export function lengthOf(seconds: number): string {
  const two = (value: number) => String(value).padStart(2, '0');
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  return hours > 0 ? `${hours}:${two(minutes)}:${two(seconds % 60)}` : `${minutes}:${two(seconds % 60)}`;
}

/** “3:07” of the tablature. */
export const minutes = (seconds: number): string => lengthOf(Math.max(0, Math.floor(seconds)));

/** A difference of tempo in plain words. Under half a percent it is not worth a sentence. */
export function describeTempo(tempo: number): string {
  const percent = Math.abs(tempo - 1) * 100;
  if (percent < 0.5) return '';
  return ` The recording is about ${percent < 9.95 ? percent.toFixed(1) : Math.round(percent)}% ${tempo > 1 ? 'faster' : 'slower'} than the tablature, and the cursor follows it.`;
}
