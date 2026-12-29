import type { ScoreSummary } from '../notation/parse';
import type { Song } from './types';

export function newSong(id: string, fileName: string, summary: ScoreSummary, source: string, now: number): Song {
  return {
    id,
    title: summary.title || fileName.replace(/\.[^.]+$/, ''),
    artist: summary.artist,
    fileName,
    source,
    license: summary.copyright,
    favorite: false,
    addedAt: now,
    openedAt: null,
    videos: [],
    activeVideo: null,
    track: 0,
    speed: 1,
    position: 0,
    scores: [],
  };
}

export type SortKey = 'recent' | 'added' | 'title' | 'artist';

const plain = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/** The songs that contain every word of the search, in the wanted order. */
export function findSongs(songs: readonly Song[], search: string, sort: SortKey, favoritesOnly: boolean): Song[] {
  const words = plain(search).split(/\s+/).filter(Boolean);
  const byText = (a: string, b: string) => a.localeCompare(b, undefined, { sensitivity: 'base', numeric: true });
  const order: Record<SortKey, (a: Song, b: Song) => number> = {
    recent: (a, b) => (b.openedAt ?? b.addedAt) - (a.openedAt ?? a.addedAt),
    added: (a, b) => b.addedAt - a.addedAt,
    title: (a, b) => byText(a.title, b.title),
    artist: (a, b) => Number(!a.artist) - Number(!b.artist) || byText(a.artist, b.artist) || byText(a.title, b.title),
  };
  return songs
    .filter((song) => {
      if (favoritesOnly && !song.favorite) return false;
      const text = plain(`${song.title} ${song.artist} ${song.fileName}`);
      return words.every((word) => text.includes(word));
    })
    .sort(order[sort]);
}
