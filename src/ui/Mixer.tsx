import type { ScorePlayer } from '../notation/scorePlayer';
import { useWatched } from './hooks';

export function Mixer({ player }: { player: ScorePlayer }) {
  const { tracks, shownTrack, source } = useWatched(player.state);
  const video = source === 'video';
  return (
    <>
      <h2>Tracks</h2>
      {video && <p className="hint">The sound comes from the video now, so the tracks cannot be mixed. Choose “Tablature sounds” under Video to mix them.</p>}
      <ul className="mixer">
        {tracks.map((track) => (
          <li key={track.index} className={track.index === shownTrack ? 'shown' : ''}>
            <button className="track-name" aria-pressed={track.index === shownTrack} title="Show this track" onClick={() => player.showTrack(track.index)}>
              <strong>{track.name}</strong>
              <span>{track.details}</span>
            </button>
            <div className="row">
              <button
                className={`button small ${track.mute ? 'on warn' : ''}`}
                aria-pressed={track.mute}
                aria-label={`Mute ${track.name}`}
                disabled={video}
                onClick={() => player.setMute(track.index, !track.mute)}
              >
                Mute
              </button>
              <button
                className={`button small ${track.solo ? 'on' : ''}`}
                aria-pressed={track.solo}
                aria-label={`Solo ${track.name}`}
                disabled={video}
                onClick={() => player.setSolo(track.index, !track.solo)}
              >
                Solo
              </button>
              <input
                type="range"
                min="0"
                max="1.5"
                step="0.05"
                value={track.volume}
                aria-label={`Volume of ${track.name}`}
                disabled={video}
                onChange={(event) => player.setTrackVolume(track.index, Number(event.target.value))}
              />
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}
