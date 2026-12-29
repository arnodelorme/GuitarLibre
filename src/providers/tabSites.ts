export type SearchBy = 'song' | 'artist';

/** A site where visitors find tablatures by themselves. It is only linked to: nothing is ever fetched from it. */
export interface TabSite {
  name: string;
  home: string;
  /** The address of the results. The words are already encoded. */
  search(words: string, by: SearchBy): string;
}

/** One line per site. The first one answers the Enter key. */
export const TAB_SITES: readonly TabSite[] = [
  { name: 'GProTab', home: 'https://gprotab.net/en', search: (words, by) => `https://gprotab.net/en/search?type=${by}&q=${words}` },
];

/** Far above any title, and keeps the address short enough for every site. */
export const MAX_WORDS = 150;

/** The address of the results for what the visitor typed, or null when there is nothing to search. */
export function searchAddress(site: TabSite, typed: string, by: SearchBy): string | null {
  // Half of an emoji cannot be encoded, so characters are counted whole and broken ones are left out.
  const clean = typed.replace(/\p{Surrogate}/gu, '').replace(/\s+/g, ' ').trim();
  const words = [...clean].slice(0, MAX_WORDS).join('').trim();
  return words ? site.search(encodeURIComponent(words), by) : null;
}
