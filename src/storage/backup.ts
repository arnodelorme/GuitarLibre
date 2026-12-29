import { MAX_FILE_BYTES } from '../notation/limits';
import { fileId } from './library';
import type { Settings, Song } from './types';
import { isRecord, toSettings, toSong } from './validate';

const FORMAT = 1;

export interface BackupContent {
  entries: { song: Song; bytes: Uint8Array }[];
  settings: Settings;
}

/** A backup that cannot be restored, with a message meant for the user. */
export class BackupError extends Error {}

function toBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

function fromBase64(text: string): Uint8Array {
  return Uint8Array.from(atob(text), (char) => char.charCodeAt(0));
}

/** The whole library as one JSON file, in parts to spare the memory. */
export function writeBackup(content: BackupContent, now: Date): Blob {
  const parts: string[] = [
    `{"app":"GuitarLibre","format":${FORMAT},"createdAt":${JSON.stringify(now.toISOString())},"settings":${JSON.stringify(content.settings)},"songs":[`,
  ];
  content.entries.forEach(({ song, bytes }, index) => {
    parts.push(`${index > 0 ? ',' : ''}{"song":${JSON.stringify(song)},"file":"${toBase64(bytes)}"}`);
  });
  parts.push(']}');
  return new Blob(parts, { type: 'application/json' });
}

/** Reads and checks a whole backup before anything is restored. Throws a BackupError. */
export async function readBackup(text: string): Promise<BackupContent> {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new BackupError('This file is not a GuitarLibre backup, or it is damaged. Nothing was changed.');
  }
  if (!isRecord(data) || data.app !== 'GuitarLibre' || !Array.isArray(data.songs)) {
    throw new BackupError('This file is not a GuitarLibre backup. Nothing was changed.');
  }
  if (data.format !== FORMAT) {
    throw new BackupError('This backup was made by another version of GuitarLibre and cannot be read. Nothing was changed.');
  }
  const entries: BackupContent['entries'] = [];
  for (const [index, item] of data.songs.entries()) {
    try {
      if (!isRecord(item) || typeof item.file !== 'string') throw new Error('file expected');
      const song = toSong(item.song);
      const bytes = fromBase64(item.file);
      if (bytes.length === 0 || bytes.length > MAX_FILE_BYTES) throw new Error('size');
      if ((await fileId(bytes)) !== song.id) throw new Error('the file does not match its fingerprint');
      entries.push({ song, bytes });
    } catch {
      throw new BackupError(`Song ${index + 1} of this backup is damaged, so nothing was restored.`);
    }
  }
  return { entries, settings: toSettings(data.settings) };
}
