import { useState, type FormEvent, type ReactNode, type RefCallback } from 'react';
import { canShareTab } from '../audio/soundTap';
import type { ScorePlayer } from '../notation/scorePlayer';
import type { Song } from '../storage/types';
import type { VideoMatcher } from '../sync/matcher';
import { normalizeOffset } from '../sync/timing';
import { videoIdFromAddress } from '../sync/videoAddress';
import type { VideoSession } from '../sync/videoSession';
import { FindVideo } from './FindVideo';
import { useWatched } from './hooks';
import { LineUp } from './LineUp';
import { minutes } from './words';
import { withVideo, type SaveSong, type VideoSearch } from './useVideoSearch';

export function VideoDock({ host, session, children }: { host: RefCallback<HTMLDivElement>; session: VideoSession | null; children: ReactNode }) {
  return (
    <div className="dock">
      <div className="video" ref={host} data-testid="video" />
      {session && <DockStatus session={session} />}
      {children}
    </div>
  );
}

interface HintProps {
  player: ScorePlayer;
  session: VideoSession;
  matcher: VideoMatcher;
  linedUp: boolean;
  openPanel(): void;
}

/** Says under the video that its line-up is missing or lost, when the panel that also says it is closed. */
export function DockHint({ player, session, matcher, linedUp, openPanel }: HintProps) {
  const { status } = useWatched(session.state);
  const { playing } = useWatched(player.state);
  const { phase, lostFrom, following } = useWatched(matcher.state);
  if (status !== 'ready' || phase !== 'idle') return null;
  if (following && lostFrom !== null) {
    return (
      <p className="dock-message warning" role="status">
        The notes of the video stopped matching the tablature around {minutes(lostFrom)}. The cursor may be wrong from there.
      </p>
    );
  }
  if (linedUp) return null;
  return (
    <div className={`dock-message stack ${playing ? 'warning' : ''}`} role="status">
      <span>{playing ? 'The cursor does not follow the music: this video is not lined up with the tablature yet.' : 'This video is not lined up with the tablature yet.'}</span>
      <button
        className="button primary"
        onClick={() => {
          openPanel();
          void matcher.start(session, canShareTab() ? 'tab' : 'microphone');
        }}
      >
        Line it up
      </button>
    </div>
  );
}

function DockStatus({ session }: { session: VideoSession }) {
  const { status, message } = useWatched(session.state);
  if (status === 'ready') return null;
  return status === 'error' ? (
    <p className="dock-message error" role="alert">
      {message} The tablature plays with its own sounds instead.
    </p>
  ) : (
    <p className="dock-message">Loading the video…</p>
  );
}

interface Props {
  player: ScorePlayer;
  song: Song;
  save: SaveSong;
  /** The running video, or null when the tablature plays its own sounds. */
  session: VideoSession | null;
  matcher: VideoMatcher;
  finder: VideoSearch;
}

export function VideoPanel({ player, song, save, session, matcher, finder }: Props) {
  const [address, setAddress] = useState('');
  const [problem, setProblem] = useState('');

  const add = (event: FormEvent) => {
    event.preventDefault();
    const videoId = videoIdFromAddress(address);
    if (!videoId) {
      setProblem('This is not the address of a YouTube video.');
      return;
    }
    setProblem('');
    setAddress('');
    save(withVideo(song.videos, videoId));
  };

  const found = finder.saved?.videos ?? [];
  const titleOf = (videoId: string) => found.find((video) => video.videoId === videoId)?.title;
  const place = found.findIndex((video) => video.videoId === song.activeVideo);

  return (
    <>
      <h2>Play along with a video</h2>
      {song.activeVideo && session && (
        <LineUp
          player={player}
          song={song}
          session={session}
          matcher={matcher}
          next={found[place + 1] ?? null}
          takeNext={(video) => {
            matcher.expectNext();
            finder.take(video, song.activeVideo);
          }}
          setTiming={(timing) => save({ videos: song.videos.map((video) => (video.videoId === song.activeVideo ? { ...video, ...timing, offset: normalizeOffset(timing.offset), linedUp: true } : video)) })}
        />
      )}
      <FindVideo song={song} finder={finder} />
      <fieldset className="choices">
        <legend>Sound</legend>
        <label>
          <input type="radio" name="sound" checked={song.activeVideo === null} onChange={() => save({ activeVideo: null })} />
          <span>Tablature sounds</span>
        </label>
        {song.videos.map((video, index) => (
          <div className="choice" key={video.videoId}>
            <label>
              <input type="radio" name="sound" checked={song.activeVideo === video.videoId} onChange={() => save({ activeVideo: video.videoId })} />
              <span>
                Video {index + 1} <small>{titleOf(video.videoId) ?? video.videoId}</small>
              </span>
            </label>
            <button
              type="button"
              className="link"
              onClick={() =>
                save({
                  videos: song.videos.filter((other) => other.videoId !== video.videoId),
                  activeVideo: song.activeVideo === video.videoId ? null : song.activeVideo,
                })
              }
            >
              Remove
            </button>
          </div>
        ))}
      </fieldset>

      {song.activeVideo && session && <OffsetEditor song={song} save={save} session={session} matcher={matcher} />}

      <form className="stack" onSubmit={add}>
        <label htmlFor="video-address">Add a YouTube video</label>
        <div className="row">
          <input
            id="video-address"
            type="text"
            inputMode="url"
            autoComplete="off"
            placeholder="https://www.youtube.com/watch?v=…"
            value={address}
            aria-invalid={problem !== ''}
            onChange={(event) => setAddress(event.target.value)}
          />
          <button className="button">Add</button>
        </div>
        {problem && (
          <p className="error" role="alert">
            {problem}
          </p>
        )}
        <p className="hint">Paste the address of the video. YouTube is contacted only when you search or choose a video, and its own privacy rules then apply.</p>
      </form>
    </>
  );
}

function OffsetEditor({ song, save, session, matcher }: { song: Song; save: Props['save']; session: VideoSession; matcher: VideoMatcher }) {
  const { status } = useWatched(session.state);
  const offset = song.videos.find((video) => video.videoId === song.activeVideo)?.offset ?? 0;
  const [draft, setDraft] = useState<string | null>(null);

  const change = (value: number) => {
    setDraft(null);
    // The visitor knows better: the page must not take the correction back.
    matcher.stopFollowing();
    save({ videos: song.videos.map((video) => (video.videoId === song.activeVideo ? { ...video, offset: normalizeOffset(value), linedUp: true } : video)) });
  };
  const commit = () => {
    if (draft === null) return;
    const value = Number(draft.replace(',', '.'));
    if (draft.trim() !== '' && Number.isFinite(value)) change(value);
    else setDraft(null);
  };

  return (
    <div className="stack offset">
      <label htmlFor="offset">Bar 1 starts in the video at</label>
      <div className="row">
        <button className="button" aria-label="Half a second earlier" onClick={() => change(offset - 0.5)}>
          −0.5
        </button>
        <button className="button" aria-label="A tenth of a second earlier" onClick={() => change(offset - 0.1)}>
          −0.1
        </button>
        <input
          id="offset"
          type="text"
          inputMode="decimal"
          value={draft ?? offset.toFixed(2)}
          onChange={(event) => setDraft(event.target.value)}
          onBlur={commit}
          onKeyDown={(event) => {
            if (event.key === 'Enter') commit();
          }}
        />
        <span>s</span>
        <button className="button" aria-label="A tenth of a second later" onClick={() => change(offset + 0.1)}>
          +0.1
        </button>
        <button className="button" aria-label="Half a second later" onClick={() => change(offset + 0.5)}>
          +0.5
        </button>
      </div>
      <button className="button" disabled={status !== 'ready'} onClick={() => change(session.videoTime)}>
        Bar 1 starts now
      </button>
      <p className="hint">
        Play the video and press “Bar 1 starts now” on the first beat of the tablature, then correct by tenths. The video leads. “Line up with the
        tablature” above does it by itself, and also finds how fast the recording is. A correction by hand moves the whole song, and ends the corrections by listening.
      </p>
    </div>
  );
}
