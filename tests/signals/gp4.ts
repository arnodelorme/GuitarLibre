/**
 * Writes a small Guitar Pro 4 file: one track of quarter notes, with the words the way that format keeps
 * them, one text for the whole song. alphaTab cannot write this format.
 */
export function gp4(words: string, bars: number, startBar = 1): Uint8Array {
  const out: number[] = [];
  const byte = (...values: number[]) => out.push(...values.map((value) => value & 255));
  const int = (value: number) => byte(value, value >> 8, value >> 16, value >> 24);
  const chars = (text: string) => byte(...[...text].map((char) => char.charCodeAt(0)));
  const text = (value: string) => {
    int(value.length + 1);
    byte(value.length);
    chars(value);
  };
  const fixed = (value: string, length: number) => {
    byte(value.length);
    chars(value.padEnd(length, '\0'));
  };

  fixed('FICHIER GUITAR PRO v4.00', 30);
  ['Small Boat', '', 'GuitarLibre', '', '', '', '', ''].forEach(text);
  int(0); // no notice
  byte(0); // no triplet feel
  int(1); // the words belong to track 1
  for (let line = 0; line < 5; line++) {
    const verse = line === 0 ? words : '';
    int(line === 0 ? startBar : 1);
    int(verse.length);
    chars(verse);
  }
  int(120);
  int(0); // key
  byte(0); // octave
  for (let channel = 0; channel < 64; channel++) {
    int(25);
    byte(13, 8, 0, 0, 0, 0, 0, 0);
  };
  int(bars);
  int(1);
  for (let bar = 0; bar < bars; bar++) byte(...(bar === 0 ? [3, 4, 4] : [0]));
  byte(0);
  fixed('Guitar', 40);
  int(6);
  [64, 59, 55, 50, 45, 40, 0].forEach(int);
  int(1); // port
  int(1); // channel
  int(2); // channel of the effects
  int(24); // frets
  int(0); // capo
  byte(255, 0, 0, 0);
  for (let bar = 0; bar < bars; bar++) {
    int(4);
    // A quarter note on the first string: the note has a kind (1, normal) and a fret.
    for (let beat = 0; beat < 4; beat++) byte(0, 0, 1 << 6, 0x20, 1, 1 + beat);
  }
  return Uint8Array.from(out);
}
