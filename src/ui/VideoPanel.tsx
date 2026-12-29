import { useState, type FormEvent, type RefCallback } from 'react';
import type { FoundVideo } from '../providers/videoSearch';
import { savedSearch } from '../storage/searches';
import type { Song, VideoLink } from '../storage/types';
import type { VideoMatcher } from '../sync/matcher';
import { normalizeOffset } from '../sync/timing';
import { videoIdFromAddress } from '../sync/videoAddress';
import type { VideoSession } from '../sync/videoSession';
import { FindVideo } from './FindVideo';
import { useWatched } from './hooks';
import { LineUp } from './LineUp';

export function VideoDock({ host, session }: { host: RefCallback<HTMLDivElement>; session: VideoSession | null }) {
  return (
    <div className="dock">
      <div className="video" ref={host} data-testid="video" />
      {session && <DockStatus session={session} />}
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
  song: Song;
  save(part: Partial<Omit<Song, 'id'>>): void;
  /** The running video, or null when the tablature plays its own sounds. */
  session: VideoSession | null;
  matcher: VideoMatcher;
}

export function VideoPanel({ song, save, session, matcher }: Props) {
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

  const found = savedSearch(song.id)?.videos ?? [];
  const titleOf = (videoId: string) => found.find((video) => video.videoId === videoId)?.title;
  /** A result that was only looked at makes room for the next one. One that was lined up stays. */
  const take = ({ videoId }: FoundVideo, rejected: string | null = null) => {
    const untouched = ({ videoId: id, offset, tempo }: VideoLink) => found.some((video) => video.videoId === id) && offset === 0 && tempo === 1;
    save(
      withVideo(
        song.videos.filter((video) => video.videoId === videoId || (video.videoId !== rejected && !untouched(video))),
        videoId,
      ),
    );
  };
  const place = found.findIndex((video) => video.videoId === song.activeVideo);

  return (
    <>
      <h2>Play along with a video</h2>
      {song.activeVideo && session && (
        <LineUp
          song={song}
          session={session}
          matcher={matcher}
          next={found[place + 1] ?? null}
          takeNext={(video) => {
            matcher.expectNext();
            take(video, song.activeVideo);
          }}
          setTiming={(timing) => save({ videos: song.videos.map((video) => (video.videoId === song.activeVideo ? { ...video, ...timing, offset: normalizeOffset(timing.offset) } : video)) })}
        />
      )}
      <FindVideo song={song} take={(video) => take(video)} />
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

      {song.activeVideo && session && <OffsetEditor song={song} save={save} session={session} />}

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

function withVideo(videos: VideoLink[], videoId: string): Pick<Song, 'videos' | 'activeVideo'> {
  const known = videos.some((video) => video.videoId === videoId);
  return { videos: known ? videos : [...videos, { videoId, offset: 0, tempo: 1 }], activeVideo: videoId };
}

function OffsetEditor({ song, save, session }: { song: Song; save: Props['save']; session: VideoSession }) {
  const { status } = useWatched(session.state);
  const offset = song.videos.find((video) => video.videoId === song.activeVideo)?.offset ?? 0;
  const [draft, setDraft] = useState<string | null>(null);

  const change = (value: number) => {
    setDraft(null);
    save({ videos: song.videos.map((video) => (video.videoId === song.activeVideo ? { ...video, offset: normalizeOffset(value) } : video)) });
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
        tablature” above does it by itself, and also finds how fast the recording is.
      </p>
    </div>
  );
}
