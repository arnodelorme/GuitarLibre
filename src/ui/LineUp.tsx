import { canShareTab, type SoundSource } from '../audio/soundTap';
import type { ScorePlayer } from '../notation/scorePlayer';
import type { FoundVideo } from '../providers/videoSearch';
import type { Song } from '../storage/types';
import type { VideoMatcher } from '../sync/matcher';
import { ENOUGH, LONGEST } from '../sync/verdict';
import type { Timing, VideoSession } from '../sync/videoSession';
import { useWatched } from './hooks';
import { Icon } from './icons';
import { describeTempo, minutes } from './words';

interface Props {
  player: ScorePlayer;
  song: Song;
  session: VideoSession;
  matcher: VideoMatcher;
  /** The next result of the search, if there is one. */
  next: FoundVideo | null;
  takeNext(video: FoundVideo): void;
  setTiming(timing: Timing): void;
}

/** Listens to the video and sets the start of bar 1, or says that the notes do not match. */
export function LineUp({ player, song, session, matcher, next, takeNext, setTiming }: Props) {
  const { phase, videoId, source, heard, error, result, following, lostFrom } = useWatched(matcher.state);
  const { status } = useWatched(session.state);
  const { playing } = useWatched(player.state);
  const { endTime } = useWatched(player.position);
  const best: SoundSource = canShareTab() ? 'tab' : 'microphone';
  const mine = videoId === session.videoId;
  if (status === 'error') return next ? <Another next={next} takeNext={takeNext} /> : null;

  if (phase !== 'idle') {
    return (
      <section className="stack line-up" aria-label="Line up">
        <p role="status">
          {phase === 'asking' && 'Waiting for your permission to hear the video…'}
          {phase === 'loading' && 'Loading the video…'}
          {phase === 'listening' && (heard > 0 ? `Listening to the video: ${heard} ${heard === 1 ? 'second' : 'seconds'}. It can take up to ${LONGEST}.` : 'Waiting for the video to play. If it does not start, press Play in the video.')}
        </p>
        <progress max={LONGEST} value={heard} aria-label="Seconds heard" />
        <p className="hint">{source === 'microphone' ? 'Keep the speakers on and the room quiet.' : 'Keep the sound of the video on.'} The page moves to bar 1 when it is done.</p>
        <button className="button" onClick={() => matcher.cancel()}>
          Cancel
        </button>
      </section>
    );
  }

  const verdict = mine ? result : null;
  const mismatch = verdict?.kind === 'mismatch';
  const lost = mine && lostFrom !== null;
  const offered = (mismatch || verdict?.kind === 'unsure' || lost) && next;
  const video = song.videos.find((one) => one.videoId === session.videoId);
  /** Seconds of the tablature after the last place that was heard. */
  const untold = endTime - (video?.points.at(-1)?.score ?? ENOUGH);
  const linedUp = video?.linedUp ?? false;
  return (
    <section className="stack line-up" aria-label="Line up">
      {!linedUp && !verdict && (
        <p className={playing ? 'problem' : ''} role="status">
          <strong>This video is not lined up with the tablature yet.</strong>
          {playing && ' The cursor does not follow the music.'}
        </p>
      )}
      {mine && error && (
        <p className="problem" role="alert">
          {error}
        </p>
      )}
      {verdict?.kind === 'match' && (
        <p className="good" role="status">
          The video and the tablature are lined up. Bar 1 starts at {clock(verdict.offset)}.{describeTempo(verdict.tempo)}
        </p>
      )}
      {mine && following && !lost && (
        <>
          <p className="hint">Now press Play. The page keeps listening while the video plays, and corrects the cursor when the recording speeds up or slows down. What it finds is kept for the next time.</p>
          <button className="link" onClick={() => matcher.stopFollowing()}>
            Stop listening
          </button>
        </>
      )}
      {linedUp && !following && untold > 60 && (
        <p className="hint">
          The last {minutes(untold)} of the song were not checked by listening, so the cursor may be early or late there.
          {best === 'tab' && ' Listen again and play to the end to correct it.'}
        </p>
      )}
      {lost && (
        <p className="problem" role="status">
          The notes of the video stopped matching the tablature around {minutes(lostFrom)}. The cursor may be wrong from there. It may be another version of the song.
        </p>
      )}
      {verdict?.kind === 'mismatch' && (
        <p className="problem" role="alert">
          The notes of this video do not seem to match the tablature.
          {verdict.shift !== 0 && ` They fit ${Math.abs(verdict.shift)} ${Math.abs(verdict.shift) === 1 ? 'semitone' : 'semitones'} ${verdict.shift < 0 ? 'lower' : 'higher'}, so it may be the same song in another key.`}
        </p>
      )}
      {verdict?.kind === 'unsure' && (
        <>
          <p className="problem" role="status">
            It is not sure that this video matches the tablature.
            {verdict.offset !== null && ` The best guess is that bar 1 starts at ${clock(verdict.offset)}.`}
          </p>
          {verdict.offset !== null && (
            <button className="button" onClick={() => setTiming({ offset: verdict.offset!, tempo: verdict.tempo, points: [] })}>
              Use this guess
            </button>
          )}
        </>
      )}
      {verdict?.kind === 'silent' && (
        <p className="problem" role="alert">
          No sound was heard. {source === 'tab' ? 'Check that the video is not muted, and that you share this tab with its sound.' : 'Turn the speakers up, and take off your headphones.'}
        </p>
      )}
      {offered && <Another next={offered} takeNext={takeNext} />}
      {(mismatch || verdict?.kind === 'unsure') && !next && <p className="hint">Search again with other words, or paste the address of another video.</p>}

      <button className={`button ${verdict || linedUp ? '' : 'primary'}`} disabled={status !== 'ready'} onClick={() => void matcher.start(session, best)}>
        <Icon name="mic" /> {verdict || (mine && error) ? 'Listen again' : 'Line up with the tablature'}
      </button>
      {!verdict && (
        <p className="hint">
          {best === 'tab'
            ? 'The page plays the video and compares its notes with the tablature. Your browser asks to share this tab: choose this tab and keep its sound on. No picture is used, and the sound is neither recorded nor sent.'
            : 'The page plays the video and compares its notes with the tablature. Turn the speakers on, take off your headphones and allow the microphone. The sound is neither recorded nor sent.'}
        </p>
      )}
      {best === 'tab' && (
        <button className="link" disabled={status !== 'ready'} onClick={() => void matcher.start(session, 'microphone')}>
          Use the microphone and the speakers instead
        </button>
      )}
    </section>
  );
}

function Another({ next, takeNext }: { next: FoundVideo; takeNext(video: FoundVideo): void }) {
  return (
    <div className="stack">
      <strong>Try another video?</strong>
      <button className="button primary" onClick={() => takeNext(next)}>
        Yes, try the next one
      </button>
      <p className="hint">Next: {next.title}</p>
    </div>
  );
}

const clock = (seconds: number) => `${seconds.toFixed(2)} seconds`;
