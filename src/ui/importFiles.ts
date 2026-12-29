import { DEMO_SOURCE, type DemoTune } from '../demo';
import { checkSize, ImportError } from '../notation/parse';
import { readScoreSummary } from '../notation/readFile';
import { fileId } from '../storage/library';
import type { SongStore } from '../storage/memory';
import { newSong } from '../storage/songs';

export interface ImportResult {
  ids: string[];
  problems: string[];
}

async function addBytes(store: SongStore, bytes: Uint8Array, fileName: string, source: string): Promise<string> {
  const id = await fileId(bytes);
  if (await store.song(id)) return id;
  const summary = await readScoreSummary(bytes, fileName);
  await store.add([{ song: newSong(id, fileName, summary, source, Date.now()), bytes }]);
  return id;
}

function explain(error: unknown, fileName: string): string {
  if (error instanceof ImportError) return error.message;
  if (error instanceof DOMException && error.name === 'QuotaExceededError') {
    return `There is no room left in the browser to keep “${fileName}”.`;
  }
  console.error(error);
  return `“${fileName}” could not be added to the library.`;
}

/** Adds files one by one. One bad file never stops the others. */
export async function importFiles(store: SongStore, files: readonly File[]): Promise<ImportResult> {
  const result: ImportResult = { ids: [], problems: [] };
  for (const file of files) {
    try {
      checkSize(file.size, file.name);
      const bytes = new Uint8Array(await file.arrayBuffer());
      result.ids.push(await addBytes(store, bytes, file.name, ''));
    } catch (error) {
      result.problems.push(explain(error, file.name));
    }
  }
  // Asks the browser not to clear the library by itself when the disk is full.
  if (result.ids.length > 0) void navigator.storage?.persist?.().catch(() => false);
  return result;
}

export function addDemo(store: SongStore, demo: DemoTune): Promise<string> {
  return addBytes(store, new TextEncoder().encode(demo.text), demo.fileName, DEMO_SOURCE);
}
