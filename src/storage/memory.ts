import type { Library } from './library';
import { DEFAULT_SETTINGS, type Settings, type Song } from './types';

/** What the pages need from the library. */
export type SongStore = Pick<Library, 'songs' | 'song' | 'file' | 'add' | 'update' | 'remove' | 'settings' | 'saveSettings'>;

/** Stands in for the library where the browser refuses storage. Everything ends with the page. */
export class MemoryStore implements SongStore {
  private readonly entries = new Map<string, { song: Song; bytes: Uint8Array }>();
  private current: Settings = DEFAULT_SETTINGS;

  async songs() {
    return [...this.entries.values()].map((entry) => entry.song);
  }
  async song(id: string) {
    return this.entries.get(id)?.song;
  }
  async file(id: string) {
    return this.entries.get(id)?.bytes;
  }
  async add(entries: readonly { song: Song; bytes: Uint8Array }[]) {
    for (const entry of entries) this.entries.set(entry.song.id, entry);
  }
  async update(id: string, part: Partial<Omit<Song, 'id'>>) {
    const entry = this.entries.get(id);
    if (entry) entry.song = { ...entry.song, ...part };
    return entry?.song;
  }
  async remove(id: string) {
    this.entries.delete(id);
  }
  async settings() {
    return this.current;
  }
  async saveSettings(settings: Settings) {
    this.current = settings;
  }
}
