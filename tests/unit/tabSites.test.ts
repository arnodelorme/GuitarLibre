import { describe, expect, it } from 'vitest';
import { MAX_WORDS, searchAddress, TAB_SITES } from '../../src/providers/tabSites';

const [gprotab] = TAB_SITES;
const address = (typed: string) => searchAddress(gprotab, typed, 'song');
const START = 'https://gprotab.net/en/search?type=song&q=';

describe('searchAddress', () => {
  it.each([
    ['hotel california', 'hotel%20california'],
    ['  hotel \t california ', 'hotel%20california'],
    ['Déjà vu', 'D%C3%A9j%C3%A0%20vu'],
    ['Rock & Roll', 'Rock%20%26%20Roll'],
    ['#1 = 100%?', '%231%20%3D%20100%25%3F'],
    ['"Don\'t" <b>', "%22Don't%22%20%3Cb%3E"],
    ['x&type=artist', 'x%26type%3Dartist'],
    ['../../users', '..%2F..%2Fusers'],
  ])('encodes %j', (typed, encoded) => {
    expect(address(typed)).toBe(START + encoded);
    expect(new URL(address(typed)!).searchParams.get('q')).toBe(typed.replace(/\s+/g, ' ').trim());
  });
  it('searches by artist', () => {
    expect(searchAddress(gprotab, 'Eagles', 'artist')).toBe('https://gprotab.net/en/search?type=artist&q=Eagles');
  });
  it.each(['', '   ', '\n\t', '\ud83c'])('has nothing to open for %j', (typed) => {
    expect(address(typed)).toBeNull();
  });
  it('cuts a very long text, never inside a character', () => {
    expect(address('a'.repeat(5000))).toBe(START + 'a'.repeat(MAX_WORDS));
    expect(new URL(address('🎸'.repeat(5000))!).searchParams.get('q')).toBe('🎸'.repeat(MAX_WORDS));
  });
});

it('every site is reached over https, at its own address', () => {
  for (const site of TAB_SITES) {
    const found = new URL(searchAddress(site, 'a song', 'song')!);
    expect(found.protocol).toBe('https:');
    expect(found.origin).toBe(new URL(site.home).origin);
  }
});
