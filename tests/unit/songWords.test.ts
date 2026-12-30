import { readFileSync } from 'node:fs';
import * as alphaTab from '@coderline/alphatab';
import { describe, expect, it } from 'vitest';
import { linesAt, songWords } from '../../src/notation/songWords';
import { gp4 } from '../signals/gp4';

const BAR = 3840;
const settings = new alphaTab.Settings();
const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');

function wordsOf(score: alphaTab.model.Score) {
  const made = new alphaTab.midi.MidiFileGenerator(score, settings, new alphaTab.midi.AlphaSynthMidiFileHandler(new alphaTab.midi.MidiFile()));
  made.generate();
  return songWords(score, made.tickLookup);
}
const load = (bytes: Uint8Array) => alphaTab.importer.ScoreLoader.loadScoreFromBytes(bytes, settings);
const fromTex = (tex: string) => wordsOf(alphaTab.importer.ScoreLoader.loadAlphaTex(tex, settings));
const texts = (words: ReturnType<typeof songWords>) => words.lines.map((line) => line.text);
const bars = (words: ReturnType<typeof songWords>) => words.lines.map((line) => Math.floor(line.tick / BAR) + 1);
/** One track with one text on each quarter note. */
const track = (name: string, list: string[], beat = '0.1') =>
  `\\track "${name}" \\staff {tabs} \\tuning (E4 B3 G3 D3 A2 E2) ${list.map((text, i) => `${beat}.4{txt ${JSON.stringify(text)}}${i % 4 === 3 ? ' |' : ''}`).join(' ')} `;

const WALK = [
  'Two small strings walk along',
  'one by one they go',
  'Past the old garden gate',
  'humming soft and low',
  'Left foot and then the right',
  'no need to run away',
  'Turn around and start again',
  'sing another day',
];

describe('lyrics', () => {
  it('joins syllables into words, and keeps the lines of the text', () => {
    const words = fromTex(read('../../src/demo/two-string-walk.alphatex'));
    expect(words.track).toBe('Melody');
    expect(texts(words)).toEqual(WALK);
    expect(bars(words)).toEqual([1, 3, 5, 7, 9, 11, 13, 15]);
  });
  it('reads them the same from a Guitar Pro 7 file', () => {
    const score = alphaTab.importer.ScoreLoader.loadAlphaTex(read('../../src/demo/two-string-walk.alphatex'), settings);
    const words = wordsOf(load(new alphaTab.exporter.Gp7Exporter().export(score, settings)));
    expect(texts(words)).toEqual(WALK);
  });
  it('reads them from a Guitar Pro 4 file, from the bar where they start', () => {
    const words = wordsOf(load(gp4('Row the lit-tle boat a-shore\r\nmind the sleep-ing [softly] crab', 5, 2)));
    expect(words.track).toBe('Guitar');
    expect(words.lines).toEqual([
      { text: 'Row the little boat ashore', tick: BAR, end: BAR + 7 * 960 },
      { text: 'mind the sleeping crab', tick: BAR + 7 * 960, end: 5 * BAR },
    ]);
  });
  it('reads them from MusicXML', () => {
    const note = (text: string, kind: string) =>
      `<note><pitch><step>E</step><octave>4</octave></pitch><duration>1</duration><type>quarter</type><lyric number="1"><syllabic>${kind}</syllabic><text>${text}</text></lyric></note>`;
    const xml = `<?xml version="1.0"?><score-partwise version="3.1"><part-list><score-part id="P1"><part-name>Lead</part-name></score-part></part-list><part id="P1"><measure number="1"><attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time></attributes>${note('Can', 'begin')}${note('dle', 'end')}${note('light', 'single')}${note('&lt;b&gt;', 'single')}</measure></part></score-partwise>`;
    expect(texts(wordsOf(load(new TextEncoder().encode(xml))))).toEqual(['Candle light <b>']);
  });
  it('sings the second verse the second time', () => {
    const words = fromTex('\\track "Lead" \\staff {tabs} \\lyrics "red boats come home" \\lyrics "blue boats sail out" \\ro 0.1.4 0.1.4 0.1.4 0.1.4 | \\rc 2 r.1');
    expect(words.lines.map((line) => [line.text, line.tick])).toEqual([
      ['red boats come home', 0],
      ['blue boats sail out', 2 * BAR],
    ]);
  });
  it('repeats the only verse when the bars are repeated', () => {
    const words = fromTex('\\track "Lead" \\staff {tabs} \\lyrics "red boats come home" \\ro \\rc 2 0.1.4 0.1.4 0.1.4 0.1.4');
    expect(words.lines.map((line) => line.tick)).toEqual([0, BAR]);
  });
});

describe('texts on the notes of a voice', () => {
  const words = fromTex(read('../fixtures/lantern-road.alphatex'));
  it('takes them from the voice, with their bars', () => {
    expect(words.track).toBe('Voix');
    expect(texts(words)).toEqual([
      'Paper lanterns down the road',
      'swing above the rain',
      // Written “har” and “bour ” on two notes, after a text that ends with a space.
      'Sing it to the empty harbour lights',
      '<img src=x onerror=alert(1)> & on',
      'Then carry me home',
    ]);
    expect(bars(words)).toEqual([3, 4, 6, 7, 11]);
  });
  it('takes a melody full of words, whatever its name, but not chords or a few remarks', () => {
    const song = 'Every morning when the kettle sings I put my slippers on the wrong feet'.split(' ');
    expect(texts(fromTex(track('Track 3', song))).join(' ')).toBe(song.join(' '));
    expect(fromTex(track('Track 3', song, '(0.1 0.2)')).lines).toEqual([]);
    expect(fromTex(track('Track 3', ['softly here', 'watch the thumb', 'now louder'])).lines).toEqual([]);
  });
  it('takes the track with the most words', () => {
    expect(fromTex(track('Choir voice', ['ooh', 'aah', 'ooh', 'aah']) + track('Lead Vocal', ['the', 'whole', 'long', 'story', 'of', 'it'])).track).toBe('Lead Vocal');
  });
  it.each([
    'let ring', 'Let Ring - - -', 'P.M.', 'palm mute', 'Capo 3', 'capo 2nd fret', 'Tuning: D A D G B E', 'Drop D', 'full bend', '1/2 step down', 'w/ slide', 'with pick',
    'harm.', 'N.H.', 'vibrato', 'rit.', 'a tempo', 'mf', 'fade out', 'D.S. al Coda', 'Verse 1', '[Chorus]', 'Intro', 'Guitar solo', 'x4', '2x', 'Repeat 3 times',
    'C', 'F#m7', 'Bb/D', 'Gsus4', 'Cmaj7', 'Am G F', 'N.C.', '1.', '- - -', 'Tabbed by somebody', 'www.example.com',
  ])('leaves out %j', (mark) => {
    expect(texts(fromTex(track('Voice', ['blue', mark, 'boats', 'sail'])))).toEqual(['blue boats sail']);
  });
  it.each(['let ring the morning bell', 'A', 'I', 'Am', 'bridge', 'ring', 'Add', 'end of the road'])('keeps %j', (word) => {
    expect(texts(fromTex(track('Voice', ['blue', word, 'boats', 'sail']))).join(' ')).toBe(`blue ${word} boats sail`);
  });
  it('takes a lone A for a chord among chords', () => {
    expect(texts(fromTex(track('Voice', ['blue', 'A', 'boats', 'E7', 'sail'])))).toEqual(['blue boats sail']);
  });
});

describe('text written by strangers', () => {
  const voice = (text: string) => {
    const score = alphaTab.importer.ScoreLoader.loadAlphaTex(track('Voice', ['one', 'two', 'three', 'four']), settings);
    const beats = score.tracks[0].staves[0].bars[0].voices[0].beats;
    beats[1].text = text;
    score.tracks[0].name = 'Voice\u0000\u202e';
    return wordsOf(score);
  };
  it('takes out control characters and marks of direction', () => {
    const words = voice('a\u0000b\u001b[31m\n\u202ec\u2028d');
    expect(texts(words)).toEqual(['one a b [31m c d three four']);
    expect(words.track).toBe('Voice');
  });
  it('cuts a text without end', () => {
    for (const line of voice('x'.repeat(5_000_000)).lines) expect(line.text.length).toBeLessThanOrEqual(260);
    for (const line of voice('(let ring '.repeat(100_000)).lines) expect(line.text.length).toBeLessThanOrEqual(260);
  });
});

describe('a file without words', () => {
  it.each(['rain-on-the-skylight', 'twelve-bar-errand'])('finds none in %s', (name) => {
    expect(fromTex(read(`../../src/demo/${name}.alphatex`))).toEqual({ track: '', lines: [] });
  });
});

describe('linesAt', () => {
  const lines = [
    { text: 'first', tick: 2 * BAR, end: 2 * BAR + 1000 },
    { text: 'second', tick: 3 * BAR, end: 3 * BAR + 1000 },
    { text: 'third', tick: 20 * BAR, end: 20 * BAR + 1000 },
  ];
  it.each([
    ['before the first line', 0, '', 'first'],
    ['on the first note', 2 * BAR, 'first', 'second'],
    ['between two lines', 2 * BAR + 2000, 'first', 'second'],
    ['on the second line', 3 * BAR, 'second', 'third'],
    ['in a long solo', 10 * BAR, '', 'third'],
    ['on the last line', 20 * BAR + 500, 'third', ''],
    ['after the last line', 30 * BAR, '', ''],
  ])('%s', (_, tick, now, next) => expect(linesAt(lines, tick)).toEqual({ now, next }));
  it('shows nothing without words', () => expect(linesAt([], 500)).toEqual({ now: '', next: '' }));
});
