import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent } from 'react';
import type { SongStore } from '../storage/memory';
import type { Settings } from '../storage/types';
import { AppContext, type AppTools } from './context';
import { Dialog } from './Dialog';
import { songAddress, useShade, useSongRoute } from './hooks';
import { Icon, type IconName } from './icons';
import { importFiles } from './importFiles';
import { LibraryPage } from './LibraryPage';
import { SongPage } from './SongPage';

interface Props {
  store: SongStore;
  /** False when the browser refuses storage. */
  kept: boolean;
  initialSettings: Settings;
}

interface Notice {
  id: number;
  message: string;
  kind: 'info' | 'error';
}

const THEMES: Record<Settings['theme'], { next: Settings['theme']; icon: IconName; label: string }> = {
  system: { next: 'light', icon: 'auto', label: 'Theme: same as the system' },
  light: { next: 'dark', icon: 'sun', label: 'Theme: light' },
  dark: { next: 'system', icon: 'moon', label: 'Theme: dark' },
};

const SHORTCUTS = [
  ['Space', 'Play or pause'],
  ['L', 'Loop on or off'],
  ['← →', 'Previous or next bar'],
  ['Home', 'Back to the start'],
  ['− +', 'Slower or faster'],
  ['M', 'Metronome'],
  ['C', 'Count-in'],
  ['F', 'Full screen'],
  ['?', 'This list'],
];

export function App({ store, kept, initialSettings }: Props) {
  const [settings, setSettings] = useState(initialSettings);
  const [notices, setNotices] = useState<Notice[]>([]);
  const [dragging, setDragging] = useState(false);
  const [importing, setImporting] = useState(false);
  const [help, setHelp] = useState(false);
  const [version, setVersion] = useState(0);
  const nextNotice = useRef(0);
  const shade = useShade(settings.theme);
  const songId = useSongRoute();

  useEffect(() => {
    document.documentElement.dataset.theme = shade;
  }, [shade]);

  const notify = useCallback((message: string, kind: Notice['kind'] = 'info') => {
    const id = nextNotice.current++;
    setNotices((list) => [...list.slice(-3), { id, message, kind }]);
    if (kind === 'info') setTimeout(() => setNotices((list) => list.filter((notice) => notice.id !== id)), 6000);
  }, []);

  const changeSettings = useCallback(
    (part: Partial<Settings>) => {
      const next = { ...settings, ...part };
      setSettings(next);
      store.saveSettings(next).catch(console.error);
    },
    [settings, store],
  );

  const importAll = useCallback(
    async (files: File[]) => {
      if (files.length === 0) return;
      setImporting(true);
      const { ids, problems } = await importFiles(store, files);
      setImporting(false);
      setVersion((value) => value + 1);
      for (const problem of problems) notify(problem, 'error');
      if (ids.length === 1) window.location.hash = songAddress(ids[0]);
      else if (ids.length > 1) notify(`${ids.length} songs are in the library.`);
    },
    [store, notify],
  );

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === '?' && !(event.target instanceof HTMLElement && event.target.matches('input, textarea, select'))) setHelp(true);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const tools = useMemo<AppTools>(
    () => ({ store, settings, shade, changeSettings, notify }),
    [store, settings, shade, changeSettings, notify],
  );

  const hasFiles = (event: DragEvent) => event.dataTransfer.types.includes('Files');
  const theme = THEMES[settings.theme];

  return (
    <AppContext value={tools}>
      <div
        className="app"
        onDragOver={(event) => {
          if (!hasFiles(event)) return;
          event.preventDefault();
          setDragging(true);
        }}
        onDragLeave={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false);
        }}
        onDrop={(event) => {
          if (!hasFiles(event)) return;
          event.preventDefault();
          setDragging(false);
          void importAll([...event.dataTransfer.files]);
        }}
      >
        <header className="top">
          <a className="brand" href="#/">
            <img src={`${import.meta.env.BASE_URL}favicon.svg`} alt="" width="26" height="26" />
            GuitarLibre
          </a>
          <span className="grow" />
          <label className={`button primary ${importing ? 'busy' : ''}`}>
            <Icon name="add" />
            {importing ? 'Reading…' : 'Import a file'}
            <input
              type="file"
              multiple
              className="hidden-input"
              disabled={importing}
              onChange={(event) => {
                const files = [...(event.target.files ?? [])];
                event.target.value = '';
                void importAll(files);
              }}
            />
          </label>
          <button className="icon-button wide-only" title="Keyboard shortcuts" aria-label="Keyboard shortcuts" onClick={() => setHelp(true)}>
            <Icon name="help" />
          </button>
          <button className="icon-button" title={theme.label} aria-label={theme.label} onClick={() => changeSettings({ theme: theme.next })}>
            <Icon name={theme.icon} />
          </button>
        </header>

        {!kept && (
          <p className="banner" role="status">
            This browser does not let the site keep anything, for example in a private window. You can play, but your songs will be gone when you close the page.
          </p>
        )}

        {songId ? <SongPage key={songId} id={songId} /> : <LibraryPage key={version} importing={importing} onFiles={(files) => void importAll(files)} />}

        <div className="notices" aria-live="polite">
          {notices.map((notice) => (
            <div key={notice.id} className={`notice ${notice.kind}`} role={notice.kind === 'error' ? 'alert' : 'status'}>
              <span>{notice.message}</span>
              <button className="icon-button" aria-label="Dismiss" onClick={() => setNotices((list) => list.filter((other) => other.id !== notice.id))}>
                <Icon name="close" />
              </button>
            </div>
          ))}
        </div>
        {dragging && <div className="drop">Drop the file to open it</div>}
        {help && (
          <Dialog title="Keyboard shortcuts" onClose={() => setHelp(false)}>
            <dl className="shortcuts">
              {SHORTCUTS.map(([key, what]) => (
                <div key={key}>
                  <dt>
                    <kbd>{key}</kbd>
                  </dt>
                  <dd>{what}</dd>
                </div>
              ))}
            </dl>
          </Dialog>
        )}
      </div>
    </AppContext>
  );
}
