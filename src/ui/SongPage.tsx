import { useCallback, useEffect, useRef, useState } from 'react';
import { ScorePlayer } from '../notation/scorePlayer';
import { ImportError } from '../notation/parse';
import { readScoreSummary } from '../notation/readFile';
import type { Settings, Song, VideoLink } from '../storage/types';
import { VideoSession } from '../sync/videoSession';
import { useApp } from './context';
import { DetailsPanel } from './DetailsPanel';
import { useWatched } from './hooks';
import { Icon, type IconName } from './icons';
import { Mixer } from './Mixer';
import { Transport } from './Transport';
import { useShortcuts } from './useShortcuts';
import { VideoDock, VideoPanel } from './VideoPanel';

type Loaded = { song: Song; bytes: Uint8Array } | { failure: string } | null;

export function SongPage({ id }: { id: string }) {
  const { store } = useApp();
  const [loaded, setLoaded] = useState<Loaded>(null);

  useEffect(() => {
    let current = true;
    async function load(): Promise<Loaded> {
      const [song, bytes] = await Promise.all([store.song(id), store.file(id)]);
      if (!song || !bytes) return { failure: 'This song is not in the library of this browser. It may have been deleted.' };
      // Read apart first: a restored file was never opened here, and must not freeze the page.
      await readScoreSummary(bytes, song.fileName);
      await store.update(id, { openedAt: Date.now() });
      return { song, bytes };
    }
    load()
      .catch((error: unknown): Loaded => {
        if (!(error instanceof ImportError)) console.error(error);
        return { failure: error instanceof ImportError ? error.message : 'This song could not be opened.' };
      })
      .then((result) => {
        if (current) setLoaded(result);
      });
    return () => {
      current = false;
    };
  }, [id, store]);

  if (!loaded) return <main className="message">Opening…</main>;
  if ('failure' in loaded) {
    return (
      <main className="message">
        <p role="alert">{loaded.failure}</p>
        <a className="button" href="#/">
          Back to the library
        </a>
      </main>
    );
  }
  return <Player initialSong={loaded.song} bytes={loaded.bytes} />;
}

type PanelName = 'tracks' | 'video' | 'details';
const PANELS: { name: PanelName; label: string; icon: IconName }[] = [
  { name: 'tracks', label: 'Tracks', icon: 'tracks' },
  { name: 'video', label: 'Video', icon: 'video' },
  { name: 'details', label: 'Details', icon: 'info' },
];
const SAVE_EVERY_MS = 3000;
const isWide = () => window.matchMedia('(min-width: 900px)').matches;

function Player({ initialSong, bytes }: { initialSong: Song; bytes: Uint8Array }) {
  const { store, settings, shade, notify } = useApp();
  const [song, setSong] = useState(initialSong);
  const [player, setPlayer] = useState<ScorePlayer | null>(null);
  const [panel, setPanel] = useState<PanelName | null>(() => (isWide() ? 'tracks' : null));
  // Read once, when the player is made. Later changes go through setLook.
  const [first] = useState({ shade, settings });

  const save = useCallback(
    (part: Partial<Omit<Song, 'id'>>) => {
      setSong((current) => ({ ...current, ...part }));
      store.update(initialSong.id, part).catch((error: unknown) => {
        console.error(error);
        notify('This change could not be saved in the browser.', 'error');
      });
    },
    [store, initialSong.id, notify],
  );

  const attach = useCallback(
    (surface: HTMLDivElement | null) => {
      if (!surface) return;
      const made = new ScorePlayer({
        surface,
        viewport: surface.parentElement!,
        base: import.meta.env.BASE_URL,
        shade: first.shade,
        staves: first.settings.staves,
        zoom: first.settings.zoom,
        volume: first.settings.volume,
        metronome: first.settings.metronome,
        countIn: first.settings.countIn,
      });
      made.setSpeed(initialSong.speed);
      made.load(bytes, initialSong.track, initialSong.position);
      setPlayer(made);

      let saved = '';
      const keep = () => {
        const { ready, shownTrack: track, speed } = made.state.get();
        const { tick, endTick } = made.position.get();
        if (!ready || endTick === 0) return;
        const part = { track, speed, position: Math.round(tick) };
        const text = JSON.stringify(part);
        if (text === saved) return;
        saved = text;
        store.update(initialSong.id, part).catch(console.error);
      };
      const timer = setInterval(keep, SAVE_EVERY_MS);
      document.addEventListener('visibilitychange', keep);
      window.addEventListener('pagehide', keep);
      return () => {
        keep();
        clearInterval(timer);
        document.removeEventListener('visibilitychange', keep);
        window.removeEventListener('pagehide', keep);
        made.close();
        setPlayer(null);
      };
    },
    [bytes, first, initialSong, store],
  );

  useEffect(() => {
    player?.setLook(shade, settings.staves, settings.zoom);
  }, [player, shade, settings.staves, settings.zoom]);
  useEffect(() => {
    document.title = `${song.title} · GuitarLibre`;
  }, [song.title]);

  const active = song.videos.find((video) => video.videoId === song.activeVideo) ?? null;

  return (
    <main className={`player ${panel ? 'with-panel' : ''} ${active ? 'with-video' : ''}`}>
      <div className="song-bar">
        <a className="icon-button" href="#/" aria-label="Back to the library" title="Back to the library">
          <Icon name="back" />
        </a>
        <div className="song-name">
          <h1>{song.title}</h1>
          {song.artist && <p>{song.artist}</p>}
        </div>
        {player && <ViewControls player={player} />}
        <div className="tabs" role="group" aria-label="Panels">
          {PANELS.map(({ name, label, icon }) => (
            <button key={name} className={`button ${panel === name ? 'on' : ''}`} aria-label={label} title={label} aria-pressed={panel === name} onClick={() => setPanel(panel === name ? null : name)}>
              <Icon name={icon} />
              <span>{label}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="viewport" data-testid="viewport">
        <div ref={attach} className="surface" />
        {player && <Progress player={player} />}
      </div>

      {player && active && <VideoHost key={active.videoId} player={player} link={active} song={song} save={save} panel={panel} />}
      {player && !active && panel === 'video' && (
        <aside className="panel" aria-label="Video">
          <VideoPanel song={song} save={save} session={null} />
        </aside>
      )}
      {player && panel === 'tracks' && (
        <aside className="panel" aria-label="Tracks">
          <Mixer player={player} />
        </aside>
      )}
      {panel === 'details' && (
        <aside className="panel" aria-label="Details">
          <DetailsPanel song={song} save={save} />
        </aside>
      )}

      {player && <Transport player={player} />}
      {player && <Shortcuts player={player} />}
    </main>
  );
}

function Shortcuts({ player }: { player: ScorePlayer }) {
  useShortcuts(player);
  return null;
}

/** Message over the music while it is prepared, or when it cannot be shown. */
function Progress({ player }: { player: ScorePlayer }) {
  const { drawn, error } = useWatched(player.state);
  if (error) {
    return (
      <p className="sheet-message" role="alert">
        {error}
      </p>
    );
  }
  return drawn ? null : <p className="sheet-message">Drawing the music…</p>;
}

function ViewControls({ player }: { player: ScorePlayer }) {
  const { settings, changeSettings } = useApp();
  const { tracks, shownTrack } = useWatched(player.state);
  return (
    <div className="view">
      <select aria-label="Track shown" value={shownTrack} onChange={(event) => player.showTrack(Number(event.target.value))}>
        {tracks.map((track) => (
          <option key={track.index} value={track.index}>
            {track.name}
          </option>
        ))}
      </select>
      <select aria-label="Notation" value={settings.staves} onChange={(event) => changeSettings({ staves: event.target.value as Settings['staves'] })}>
        <option value="both">Notes and tab</option>
        <option value="tab">Tab only</option>
        <option value="notation">Notes only</option>
      </select>
      <select aria-label="Size" value={settings.zoom} onChange={(event) => changeSettings({ zoom: Number(event.target.value) })}>
        {[0.6, 0.8, 1, 1.2, 1.5].map((zoom) => (
          <option key={zoom} value={zoom}>
            {Math.round(zoom * 100)}%
          </option>
        ))}
      </select>
    </div>
  );
}

interface VideoHostProps {
  player: ScorePlayer;
  link: VideoLink;
  song: Song;
  save(part: Partial<Omit<Song, 'id'>>): void;
  panel: PanelName | null;
}

/** Keeps the video in view for as long as it leads, whichever panel is open. */
function VideoHost({ player, link, song, save, panel }: VideoHostProps) {
  const [session, setSession] = useState<VideoSession | null>(null);
  const offset = useRef(link.offset);

  const attach = useCallback(
    (host: HTMLDivElement | null) => {
      if (!host) return;
      const made = new VideoSession(host, player, link.videoId, offset.current);
      setSession(made);
      return () => {
        made.close();
        setSession(null);
      };
    },
    [player, link.videoId],
  );

  useEffect(() => {
    offset.current = link.offset;
    session?.setOffset(link.offset);
  }, [session, link.offset]);

  return (
    <>
      <VideoDock host={attach} session={session} />
      {panel === 'video' && (
        <aside className="panel" aria-label="Video">
          <VideoPanel song={song} save={save} session={session} />
        </aside>
      )}
    </>
  );
}
