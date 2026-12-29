import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanWords, problemOf, readLength, readResults, youTubeResults } from '../../src/providers/videoSearch';
import { savedSearch, saveSearch } from '../../src/storage/searches';
import { describeTempo, lengthOf } from '../../src/ui/words';

describe('results of the search', () => {
  it('keeps plain texts and drops what is not a video', () => {
    const answer = {
      items: [
        { id: { videoId: 'abcDEF_-123' }, snippet: { title: 'A &amp;amp; B &#39;n&#39; &lt;b&gt;\n', channelTitle: 'C' } },
        { id: { videoId: '"><script>' }, snippet: { title: 'x', channelTitle: 'y' } },
        { id: { videoId: 'abcDEF_-124' } },
        null,
      ],
    };
    expect(readResults(answer)).toEqual([
      { videoId: 'abcDEF_-123', title: "A &amp; B 'n' <b>", channel: 'C', seconds: null },
      { videoId: 'abcDEF_-124', title: '', channel: '', seconds: null },
    ]);
  });
  it.each([null, 'text', [], {}, { items: 3 }])('reads nothing in %j', (answer) => expect(readResults(answer)).toEqual([]));
  it.each([
    ['PT3M7S', 187],
    ['PT1H', 3600],
    ['P1DT2S', 86402],
    ['P0D', null],
    ['3:07', null],
    [undefined, null],
  ])('reads the length %s', (text, seconds) => expect(readLength(text)).toBe(seconds));
  it('shows lengths and tempos in plain words', () => {
    expect([59, 187, 3723].map(lengthOf)).toEqual(['0:59', '3:07', '1:02:03']);
    expect(describeTempo(1.004)).toBe('');
    expect(describeTempo(0.97)).toContain('about 3.0% slower');
  });
});

describe('words of the search', () => {
  it('go into the address without breaking it', () => {
    expect(youTubeResults('  AC/DC & friends\n#1 ')).toBe('https://www.youtube.com/results?search_query=AC%2FDC+%26+friends+%231');
    expect(cleanWords(`a\ud83c b ${'x'.repeat(400)}`)).toHaveLength(150);
  });
});

describe('why a search failed', () => {
  it.each([
    [403, { error: { errors: [{ reason: 'quotaExceeded' }] } }, 'quota'],
    [429, null, 'quota'],
    [403, { error: { errors: [{ reason: 'forbidden' }] } }, 'key'],
    [400, { error: { details: [{ reason: 'API_KEY_INVALID' }] } }, 'key'],
    [400, { error: { message: 'Invalid value' } }, 'other'],
    [500, null, 'other'],
  ])('%i %j is %s', (status, answer, problem) => expect(problemOf(status, answer)).toBe(problem));
});

describe('saved searches', () => {
  const day = 24 * 3600 * 1000;
  const search = (at: number) => ({ words: 'a song', at, videos: [{ videoId: 'abcDEF_-123', title: 'T', channel: 'C', seconds: 10 }] });
  let kept: Map<string, string>;
  beforeEach(() => {
    kept = new Map();
    vi.stubGlobal('localStorage', {
      getItem: (name: string) => kept.get(name) ?? null,
      setItem: (name: string, value: string) => void kept.set(name, value),
      removeItem: (name: string) => void kept.delete(name),
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('come back for their song, and are gone after 29 days', () => {
    saveSearch('one', search(1000));
    saveSearch('two', search(2000));
    expect(savedSearch('one', 3000)).toEqual(search(1000));
    expect(savedSearch('three', 3000)).toBeNull();
    expect(savedSearch('one', 1000 + 29 * day)).toBeNull();
    saveSearch('two', search(30 * day));
    expect([...kept.values()].join()).not.toContain('"one"');
  });
  it('are checked again when they are read', () => {
    kept.set('guitarlibre.searches', JSON.stringify({ one: { ...search(1000), videos: [{ videoId: 'bad', title: 'T', channel: 'C' }, search(0).videos[0]] }, two: 7 }));
    expect(savedSearch('one', 2000)?.videos).toEqual(search(0).videos);
    expect(savedSearch('two', 2000)).toBeNull();
    kept.set('guitarlibre.searches', '{');
    expect(savedSearch('one', 2000)).toBeNull();
  });
});
