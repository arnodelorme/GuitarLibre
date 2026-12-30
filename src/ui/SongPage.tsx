import { useCallback, useEffect, useRef, useState } from 'react';
import { ScorePlayer } from '../notation/scorePlayer';
import { Listener } from '../practice/listener';
import { ImportError } from '../notation/parse';
import { readScoreSummary } from '../notation/readFile';
import { MAX_SCORES, type Settings, type Song, type VideoLink } from '../storage/types';
import { VideoMatcher } from '../sync/matcher';
import { VideoSession, type Timing } from '../sync/videoSession';
import { useApp } from './context';
import { DetailsPanel } from './DetailsPanel';
import { useWatched } from './hooks';
import { Icon, type IconName } from './icons';
import { ListenPanel } from './ListenPanel';
import { Mixer } from './Mixer';
import { listenerOptions } from './listening';
import { Transport } from './Transport';
import { useShortcuts } from './useShortcuts';
import { useVideoSearch, type SaveSong, type VideoSearch } from './useVideoSearch';
import { DockHint, VideoDock, VideoPanel } from './VideoPanel';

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

type PanelName = 'tracks' | 'listen' | 'video' | 'details';
const PANELS: { name: PanelName; label: string; icon: IconName }[] = [
  { name: 'tracks', label: 'Tracks', icon: 'tracks' },
  { name: 'listen', label: 'Listen', icon: 'mic' },
  { name: 'video', label: 'Video', icon: 'video' },
  { name: 'details', label: 'Details', icon: 'info' },
];
const SAVE_EVERY_MS = 3000;
const isWide = () => window.matchMedia('(min-width: 900px)').matches;

function Player({ initialSong, bytes }: { initialSong: Song; bytes: Uint8Array }) {
  const { store, settings, shade, changeSettings, notify } = useApp();
  const [song, setSong] = useState(initialSong);
  const [player, setPlayer] = useState<ScorePlayer | null>(null);
  const [listener, setListener] = useState<Listener | null>(null);
  const [matcher, setMatcher] = useState<VideoMatcher | null>(null);
  const scores = useRef(initialSong.scores);
  const [panel, setPanel] = useState<PanelName | null>(() => (isWide() ? 'tracks' : null));
  // Read once, when the player is made. Later changes go through setLook.
  const [first] = useState({ shade, settings });

  // The song with every change made so far, also those that are not drawn yet.
  const latest = useRef(initialSong);
  const save = useCallback<SaveSong>(
    (change) => {
      const part = typeof change === 'function' ? change(latest.current) : change;
      latest.current = { ...latest.current, ...part };
      setSong(latest.current);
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
        onBarsDragged: (from, to) => notify(`Bars ${from + 1} to ${to + 1} now repeat. Press “Loop is on” at the bottom to stop it.`),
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
    [bytes, first, initialSong, store, notify],
  );

  useEffect(() => {
    player?.setLook(shade, settings.staves, settings.zoom);
  }, [player, shade, settings.staves, settings.zoom]);
  const keepDelay = useRef<(seconds: number) => void>(() => undefined);
  useEffect(() => {
    keepDelay.current = (seconds) => changeSettings({ micDelay: Math.round(seconds * 1000) });
  }, [changeSettings]);
  useEffect(() => {
    if (!player) return;
    const made = new Listener(
      player,
      listenerOptions(first.settings),
      (run) => {
        scores.current = [...scores.current, run].slice(-MAX_SCORES);
        save({ scores: scores.current });
      },
      (seconds) => keepDelay.current(seconds),
    );
    setListener(made);
    return () => {
      made.close();
      setListener(null);
    };
  }, [player, first, save]);
  useEffect(() => {
    listener?.configure(listenerOptions(settings));
  }, [listener, settings]);

  const keepTiming = useRef<(videoId: string, timing: Timing) => void>(() => undefined);
  useEffect(() => {
    keepTiming.current = (videoId, timing) => save((now) => ({ videos: now.videos.map((video) => (video.videoId === videoId ? { ...video, ...timing, linedUp: true } : video)) }));
  }, [save]);
  useEffect(() => {
    if (!player) return;
    const made = new VideoMatcher(player, listenerOptions(first.settings), (videoId, timing) => keepTiming.current(videoId, timing));
    setMatcher(made);
    return () => {
      made.close();
      setMatcher(null);
    };
  }, [player, first]);
  useEffect(() => {
    matcher?.configure(listenerOptions(settings));
  }, [matcher, settings]);

  useEffect(() => {
    document.title = `${song.title} · GuitarLibre`;
  }, [song.title]);

  const finder = useVideoSearch(song, save, matcher);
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
              {name === 'listen' && listener && <Live listener={listener} />}
            </button>
          ))}
        </div>
      </div>

      <div className="viewport" data-testid="viewport">
        <div ref={attach} className="surface" />
        {player && <Progress player={player} />}
      </div>

      {player && matcher && active && <VideoHost key={active.videoId} player={player} matcher={matcher} link={active} song={song} save={save} finder={finder} panel={panel} openPanel={() => setPanel('video')} />}
      {player && matcher && !active && panel === 'video' && (
        <aside className="panel" aria-label="Video">
          <VideoPanel player={player} song={song} save={save} session={null} matcher={matcher} finder={finder} />
        </aside>
      )}
      {player && panel === 'tracks' && (
        <aside className="panel" aria-label="Tracks">
          <Mixer player={player} />
        </aside>
      )}
      {player && listener && panel === 'listen' && (
        <aside className="panel" aria-label="Listen">
          <ListenPanel player={player} listener={listener} scores={song.scores} />
        </aside>
      )}
      {panel === 'details' && (
        <aside className="panel" aria-label="Details">
          <DetailsPanel song={song} save={save} player={player} />
        </aside>
      )}

      {player && <Transport player={player} />}
      {player && <Shortcuts player={player} />}
    </main>
  );
}

/** Shows that the microphone is on, whichever panel is open. */
function Live({ listener }: { listener: Listener }) {
  const { status } = useWatched(listener.state);
  return status === 'on' ? <i className="live" role="img" aria-label="The microphone is on" /> : null;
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
  matcher: VideoMatcher;
  link: VideoLink;
  song: Song;
  save: SaveSong;
  finder: VideoSearch;
  panel: PanelName | null;
  openPanel(): void;
}

/** Keeps the video in view for as long as it leads, whichever panel is open. */
function VideoHost({ player, matcher, link, song, save, finder, panel, openPanel }: VideoHostProps) {
  const [session, setSession] = useState<VideoSession | null>(null);
  const timing = useRef<Timing>(link);

  const attach = useCallback(
    (host: HTMLDivElement | null) => {
      if (!host) return;
      const made = new VideoSession(host, player, link.videoId, timing.current);
      setSession(made);
      matcher.attach(made);
      return () => {
        matcher.detach(made);
        made.close();
        setSession(null);
      };
    },
    [player, matcher, link.videoId],
  );

  useEffect(() => {
    timing.current = { offset: link.offset, tempo: link.tempo, points: link.points };
    session?.setTiming(timing.current);
  }, [session, link.offset, link.tempo, link.points]);

  return (
    <>
      <VideoDock host={attach} session={session}>
        {session && panel !== 'video' && <DockHint player={player} session={session} matcher={matcher} linedUp={link.linedUp} openPanel={openPanel} />}
      </VideoDock>
      {panel === 'video' && (
        <aside className="panel" aria-label="Video">
          <VideoPanel player={player} song={song} save={save} session={session} matcher={matcher} finder={finder} />
        </aside>
      )}
    </>
  );
}
