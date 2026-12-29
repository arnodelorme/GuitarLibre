import { useCallback, useEffect, useMemo, useState } from 'react';
import { DEMO_TUNES, type DemoTune } from '../demo';
import { BackupError, readBackup, writeBackup, type BackupContent } from '../storage/backup';
import { findSongs, type SortKey } from '../storage/songs';
import type { Song } from '../storage/types';
import { useApp } from './context';
import { Dialog } from './Dialog';
import { FindSong, type FindSongProps } from './FindSong';
import { songAddress } from './hooks';
import { Icon } from './icons';
import { addDemo } from './importFiles';

/** A backup holds many songs as text. This is far above any real library, and spares the memory. */
const MAX_BACKUP_BYTES = 500 * 1024 * 1024;

function count(n: number): string {
  return `${n} song${n === 1 ? '' : 's'}`;
}

export function LibraryPage({ importing, onFiles }: FindSongProps) {
  const { store, settings, changeSettings, notify } = useApp();
  const [songs, setSongs] = useState<Song[] | null>(null);
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState<SortKey>('recent');
  const [favorites, setFavorites] = useState(false);
  const [deleting, setDeleting] = useState<Song | null>(null);
  const [restoring, setRestoring] = useState<BackupContent | null>(null);

  const reload = useCallback(
    () =>
      store.songs().then(setSongs, (error: unknown) => {
        console.error(error);
        setSongs([]);
        notify('The library could not be read.', 'error');
      }),
    [store, notify],
  );
  useEffect(() => {
    document.title = 'GuitarLibre';
    void reload();
  }, [reload]);

  const shown = useMemo(() => findSongs(songs ?? [], search, sort, favorites), [songs, search, sort, favorites]);

  const run = async (task: () => Promise<void>, failure: string) => {
    try {
      await task();
    } catch (error) {
      if (!(error instanceof BackupError)) console.error(error);
      notify(error instanceof BackupError ? error.message : failure, 'error');
    }
  };

  const openDemo = (demo: DemoTune) =>
    run(async () => {
      window.location.hash = songAddress(await addDemo(store, demo));
    }, 'This tune could not be opened.');

  const backUp = () =>
    run(async () => {
      const entries: BackupContent['entries'] = [];
      for (const song of await store.songs()) {
        const bytes = await store.file(song.id);
        if (bytes) entries.push({ song, bytes });
      }
      const now = new Date();
      const url = URL.createObjectURL(writeBackup({ entries, settings }, now));
      const link = document.createElement('a');
      link.href = url;
      link.download = `guitarlibre-backup-${now.toISOString().slice(0, 10)}.json`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
      notify(`Backup of ${count(entries.length)} saved to your downloads.`);
    }, 'The backup could not be made.');

  const chooseBackup = (file: File) =>
    run(async () => {
      if (file.size > MAX_BACKUP_BYTES) throw new BackupError('This file is too large to be a backup. Nothing was changed.');
      setRestoring(await readBackup(await file.text()));
    }, 'This file could not be read. Nothing was changed.');

  const restore = (content: BackupContent) =>
    run(async () => {
      await store.add(content.entries);
      changeSettings(content.settings);
      await reload();
      notify(`${count(content.entries.length)} restored.`);
    }, 'The backup could not be restored. There may be no room left in the browser.');

  const known = new Set(songs?.map((song) => song.id));
  const replaced = restoring?.entries.filter(({ song }) => known.has(song.id)).length ?? 0;

  return (
    <main className="library">
      <section className="intro">
        <h1>Practice guitar at your own pace</h1>
        <p>
          Open a Guitar Pro file, slow it down, loop the hard bars and play along with a video. No file yet? Find one here, or try one of the tunes below.
        </p>
      </section>

      <FindSong importing={importing} onFiles={onFiles} />

      <section aria-labelledby="demos">
        <h2 id="demos">Tunes to try</h2>
        <ul className="demos">
          {DEMO_TUNES.map((demo) => (
            <li key={demo.fileName}>
              <button className="demo" onClick={() => void openDemo(demo)}>
                <strong>{demo.title}</strong>
                <span>{demo.about}</span>
              </button>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="songs">
        <div className="section-head">
          <h2 id="songs">Your songs</h2>
          {songs && songs.length > 0 && (
            <div className="filters">
              <input type="search" placeholder="Search title or artist" aria-label="Search your songs" value={search} onChange={(event) => setSearch(event.target.value)} />
              <select aria-label="Sort songs" value={sort} onChange={(event) => setSort(event.target.value as SortKey)}>
                <option value="recent">Last opened</option>
                <option value="added">Last added</option>
                <option value="title">Title</option>
                <option value="artist">Artist</option>
              </select>
              <button className={`button ${favorites ? 'on' : ''}`} aria-pressed={favorites} onClick={() => setFavorites(!favorites)}>
                <Icon name="star" /> Favorites
              </button>
            </div>
          )}
        </div>
        {songs?.length === 0 && <p className="empty">No songs yet. The files you import and the tunes you open are kept here.</p>}
        {songs && songs.length > 0 && shown.length === 0 && <p className="empty">No song matches.</p>}
        <ul className="songs" data-testid="songs">
          {shown.map((song) => (
            <li key={song.id}>
              <a href={songAddress(song.id)}>
                <strong>{song.title}</strong>
                <span>{song.artist || 'Unknown artist'}</span>
              </a>
              {song.videos.length > 0 && (
                <span className="badge" title="Has a video">
                  <Icon name="video" />
                </span>
              )}
              <button
                className={`icon-button star ${song.favorite ? 'on' : ''}`}
                aria-pressed={song.favorite}
                aria-label={`Favorite: ${song.title}`}
                onClick={() =>
                  void run(async () => {
                    await store.update(song.id, { favorite: !song.favorite });
                    await reload();
                  }, 'The change could not be saved.')
                }
              >
                <Icon name="star" />
              </button>
              <button className="icon-button" aria-label={`Delete ${song.title}`} onClick={() => setDeleting(song)}>
                <Icon name="trash" />
              </button>
            </li>
          ))}
        </ul>
      </section>

      <section className="keep" aria-labelledby="keep">
        <h2 id="keep">Keep your songs safe</h2>
        <p>
          Your songs live only in this browser, on this device. <strong>Clearing the browser’s data deletes the library.</strong> Save a backup from time to time,
          and use it to move your songs to another device.
        </p>
        <div className="row">
          <button className="button" disabled={!songs?.length} onClick={() => void backUp()}>
            Save a backup
          </button>
          <label className="button">
            Restore a backup
            <input
              type="file"
              accept=".json,application/json"
              className="hidden-input"
              data-testid="restore"
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = '';
                if (file) void chooseBackup(file);
              }}
            />
          </label>
        </div>
      </section>

      <footer>
        <p>
          Nothing you import leaves this device. There is no account and no tracking. YouTube is contacted only when you search for a video or play a song with one. The software is
          free and open source, but the music you import keeps its own copyright.
        </p>
        <p>
          <a href="https://github.com/arnodelorme/GuitarLibre">Source code and help</a> ·{' '}
          <a href={`${import.meta.env.BASE_URL}third-party.txt`}>Third-party licenses</a>
        </p>
      </footer>

      {deleting && (
        <Dialog
          title={`Delete “${deleting.title}”?`}
          onClose={() => setDeleting(null)}
          action={{
            label: 'Delete',
            danger: true,
            run: () =>
              void run(async () => {
                await store.remove(deleting.id);
                await reload();
              }, 'The song could not be deleted.'),
          }}
        >
          <p>The file, its videos and its settings are removed from this browser. The original file on your disk is not touched.</p>
        </Dialog>
      )}
      {restoring && (
        <Dialog
          title={`Restore ${count(restoring.entries.length)}?`}
          onClose={() => setRestoring(null)}
          action={{ label: 'Restore', run: () => void restore(restoring) }}
        >
          <p>
            {replaced > 0
              ? `${count(replaced)} already here will go back to the way ${replaced === 1 ? 'it was' : 'they were'} in the backup. `
              : ''}
            Other songs in your library stay. Your theme and playing preferences are taken from the backup.
          </p>
        </Dialog>
      )}
    </main>
  );
}
