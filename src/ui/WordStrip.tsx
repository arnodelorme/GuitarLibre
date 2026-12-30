import type { ScorePlayer } from '../notation/scorePlayer';
import { linesAt } from '../notation/songWords';
import { useWatched } from './hooks';

/** The line being sung, with the next one under it. The text comes from the file: only ever shown as text. */
export function WordStrip({ player }: { player: ScorePlayer }) {
  const words = useWatched(player.words);
  const { tick } = useWatched(player.position);
  const { now, next } = linesAt(words?.lines ?? [], tick);
  return (
    <div className="words" role="group" aria-label="Words of the song" dir="auto">
      <p className="now" data-testid="words-now">
        <span aria-hidden={!now}>{now || '♪'}</span>
      </p>
      <p className="next" data-testid="words-next">
        <span>{next}</span>
      </p>
    </div>
  );
}
