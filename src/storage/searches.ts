import type { FoundVideo } from '../providers/videoSearch';
import { isVideoId } from '../sync/videoAddress';
import { isRecord } from './validate';

/** The last search made for a song. */
export interface SavedSearch {
  words: string;
  at: number;
  videos: FoundVideo[];
}

const SEARCHES = 'guitarlibre.searches';
const KEY = 'guitarlibre.youtube-key';
/** YouTube asks that its data be kept for 30 days at most. */
const KEPT_MS = 29 * 24 * 3600 * 1000;
const MOST = 100;

/**
 * What belongs to this browser only, and never goes into a backup: the results of searches, and the
 * visitor's own key. Where the browser refuses storage, it is kept until the page is closed.
 */
const memory = new Map<string, string>();

function read(name: string): string | null {
  try {
    return localStorage.getItem(name) ?? memory.get(name) ?? null;
  } catch {
    return memory.get(name) ?? null;
  }
}

function write(name: string, value: string) {
  memory.set(name, value);
  try {
    localStorage.setItem(name, value);
  } catch {
    // The copy in memory is left.
  }
}

function forget(name: string) {
  memory.delete(name);
  try {
    localStorage.removeItem(name);
  } catch {
    // It was never there.
  }
}

function toSearch(value: unknown, now: number): SavedSearch | null {
  if (!isRecord(value) || typeof value.words !== 'string' || typeof value.at !== 'number' || !Array.isArray(value.videos)) return null;
  if (!(value.at <= now && now - value.at < KEPT_MS)) return null;
  const videos = value.videos.flatMap((video): FoundVideo[] =>
    isRecord(video) && isVideoId(video.videoId) && typeof video.title === 'string' && typeof video.channel === 'string'
      ? [{ videoId: video.videoId, title: video.title, channel: video.channel, seconds: typeof video.seconds === 'number' ? video.seconds : null }]
      : [],
  );
  return { words: value.words, at: value.at, videos };
}

function searches(now: number): [string, SavedSearch][] {
  let data: unknown;
  try {
    data = JSON.parse(read(SEARCHES) ?? '{}');
  } catch {
    return [];
  }
  return Object.entries(isRecord(data) ? data : {}).flatMap(([id, value]): [string, SavedSearch][] => {
    const search = toSearch(value, now);
    return search ? [[id, search]] : [];
  });
}

/** The last results for this song, so that a song is searched once and not at each opening. */
export function savedSearch(songId: string, now = Date.now()): SavedSearch | null {
  return searches(now).find(([id]) => id === songId)?.[1] ?? null;
}

export function saveSearch(songId: string, search: SavedSearch) {
  const others = searches(search.at).filter(([id]) => id !== songId);
  write(SEARCHES, JSON.stringify(Object.fromEntries([...others.slice(1 - MOST), [songId, search]])));
}

export const ownKey = (): string => read(KEY) ?? '';

/** Keeps the visitor's key in this browser, or forgets it when it is empty. */
export function saveOwnKey(key: string) {
  if (key) write(KEY, key);
  else forget(KEY);
}
