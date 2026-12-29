import { useSyncExternalStore } from 'react';
import type { Settings } from '../storage/types';
import type { Watched } from '../watched';

export function useWatched<T>(watched: Watched<T>): T {
  return useSyncExternalStore(watched.subscribe, watched.get);
}

const darkQuery = window.matchMedia('(prefers-color-scheme: dark)');

function watchDark(listener: () => void) {
  darkQuery.addEventListener('change', listener);
  return () => darkQuery.removeEventListener('change', listener);
}

export function useShade(theme: Settings['theme']): 'light' | 'dark' {
  const systemDark = useSyncExternalStore(watchDark, () => darkQuery.matches);
  if (theme === 'system') return systemDark ? 'dark' : 'light';
  return theme;
}

function watchHash(listener: () => void) {
  window.addEventListener('hashchange', listener);
  return () => window.removeEventListener('hashchange', listener);
}

/** Pages are kept in the hash, so a reload on GitHub Pages always finds index.html. */
export function useSongRoute(): string | null {
  const hash = useSyncExternalStore(watchHash, () => window.location.hash);
  return /^#\/song\/([0-9a-f]{64})$/.exec(hash)?.[1] ?? null;
}

export function songAddress(id: string): string {
  return `#/song/${id}`;
}
