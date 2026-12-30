import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { Settings, Song, StoredFile } from './types';
import { toSettings } from './validate';

interface Schema extends DBSchema {
  songs: { key: string; value: Song };
  files: { key: string; value: StoredFile };
  settings: { key: string; value: Settings };
}

const SETTINGS_KEY = 'main';

/** Songs kept by an earlier version have no scores, and their videos no tempo. */
const complete = (song: Song): Song => ({
  ...song,
  scores: song.scores ?? [],
  videos: song.videos.map((video) => ({ ...video, tempo: video.tempo ?? 1 })),
});

/** The song library, kept in the browser with IndexedDB. */
export class Library {
  private readonly db: IDBPDatabase<Schema>;

  private constructor(db: IDBPDatabase<Schema>) {
    this.db = db;
  }

  static async open(name = 'guitarlibre'): Promise<Library> {
    const db = await openDB<Schema>(name, 1, {
      upgrade(database) {
        database.createObjectStore('songs', { keyPath: 'id' });
        database.createObjectStore('files', { keyPath: 'id' });
        database.createObjectStore('settings');
      },
    });
    return new Library(db);
  }

  async songs(): Promise<Song[]> {
    return (await this.db.getAll('songs')).map(complete);
  }

  async song(id: string): Promise<Song | undefined> {
    const song = await this.db.get('songs', id);
    return song && complete(song);
  }

  async file(id: string): Promise<Uint8Array | undefined> {
    return (await this.db.get('files', id))?.bytes;
  }

  /** Adds songs with their files, all of them or none. A song already there is replaced. */
  async add(entries: readonly { song: Song; bytes: Uint8Array }[]): Promise<void> {
    const tx = this.db.transaction(['songs', 'files'], 'readwrite');
    const writes = entries.flatMap(({ song, bytes }) => [
      tx.objectStore('songs').put(song),
      tx.objectStore('files').put({ id: song.id, bytes }),
    ]);
    await Promise.all([...writes, tx.done]);
  }

  /** Changes some fields of a song. Does nothing when the song was deleted meanwhile. */
  async update(id: string, part: Partial<Omit<Song, 'id'>>): Promise<Song | undefined> {
    const tx = this.db.transaction('songs', 'readwrite');
    const current = await tx.store.get(id);
    const next = current && { ...current, ...part };
    if (next) await tx.store.put(next);
    await tx.done;
    return next;
  }

  async remove(id: string): Promise<void> {
    const tx = this.db.transaction(['songs', 'files'], 'readwrite');
    await Promise.all([tx.objectStore('songs').delete(id), tx.objectStore('files').delete(id), tx.done]);
  }

  async settings(): Promise<Settings> {
    return toSettings(await this.db.get('settings', SETTINGS_KEY));
  }

  async saveSettings(settings: Settings): Promise<void> {
    await this.db.put('settings', settings, SETTINGS_KEY);
  }

  close(): void {
    this.db.close();
  }
}

/** The SHA-256 of a file, as 64 hexadecimal digits. */
export async function fileId(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', bytes as Uint8Array<ArrayBuffer>);
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}
