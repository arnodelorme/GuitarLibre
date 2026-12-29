import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { MAX_FILE_BYTES } from '../../src/notation/limits';
import { checkSize, ImportError, summarize } from '../../src/notation/parse';

const read = (path: string) => new Uint8Array(readFileSync(new URL(path, import.meta.url)));
const gp = () => read('../fixtures/twelve-bar-errand.gp');

function problemOf(run: () => unknown): string {
  try {
    run();
  } catch (error) {
    if (error instanceof ImportError) return error.problem;
    throw error;
  }
  return 'none';
}

describe('summarize', () => {
  it('reads a Guitar Pro file', () => {
    expect(summarize(gp(), 'tune.gp')).toEqual({
      title: 'Twelve Bar Errand',
      artist: 'GuitarLibre',
      copyright: 'Original tune written for GuitarLibre, MIT license',
      bars: 12,
      tracks: ['Lead guitar', 'Rhythm guitar', 'Bass', 'Drums'],
    });
  });
  it.each(['two-string-walk', 'rain-on-the-skylight', 'twelve-bar-errand'])('reads the demonstration tune %s', (name) => {
    expect(summarize(read(`../../src/demo/${name}.alphatex`), name).bars).toBeGreaterThanOrEqual(12);
  });
  it('reads MusicXML', () => {
    const xml = `<?xml version="1.0"?><score-partwise version="3.1"><work><work-title>Tiny</work-title></work><part-list><score-part id="P1"><part-name>Gtr</part-name></score-part></part-list><part id="P1"><measure number="1"><attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time></attributes><note><pitch><step>E</step><octave>4</octave></pitch><duration>4</duration><type>whole</type></note></measure></part></score-partwise>`;
    expect(summarize(new TextEncoder().encode(xml), 'tiny.xml').title).toBe('Tiny');
  });
  it('refuses an empty file', () => expect(problemOf(() => summarize(new Uint8Array(), 'x.gp'))).toBe('empty'));
  it('refuses a very large file without reading it', () => expect(problemOf(() => checkSize(MAX_FILE_BYTES + 1, 'x.gp'))).toBe('too-large'));
  it('refuses what is not music', () => {
    expect(problemOf(() => summarize(new TextEncoder().encode('Dear diary, <b>no music</b> here.'), 'x.txt'))).toBe('unreadable');
    expect(problemOf(() => summarize(new Uint8Array(5000).map((_, i) => (i * 7919) % 256), 'x.gp'))).toBe('no-music');
  });
  it('refuses a cut file', () => expect(problemOf(() => summarize(gp().slice(0, 3000), 'x.gp'))).toBe('unreadable'));
  it('names the file in the message', () => expect(() => summarize(new Uint8Array(), 'my song.gp')).toThrow('“my song.gp” is empty.'));
});
