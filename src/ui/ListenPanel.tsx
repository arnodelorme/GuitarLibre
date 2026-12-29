import { useEffect, useState } from 'react';
import { listInputs, type InputDevice } from '../audio/microphone';
import { centsOff, nameOf } from '../audio/pitch';
import type { ScorePlayer } from '../notation/scorePlayer';
import { percentOf, type Run, type Tally } from '../practice/judge';
import type { Listener } from '../practice/listener';
import { useApp } from './context';
import { useWatched } from './hooks';
import { Icon } from './icons';
import { USUAL_DELAY } from './listening';

interface Props {
  player: ScorePlayer;
  listener: Listener;
  scores: Run[];
}

const TIMINGS = [
  [60, 'Strict (60 ms)'],
  [100, 'Normal (100 ms)'],
  [150, 'Easy (150 ms)'],
] as const;
const TUNINGS = [
  [30, 'Strict (30 cents)'],
  [50, 'Normal (50 cents)'],
  [70, 'Easy (70 cents)'],
] as const;

export function ListenPanel({ player, listener, scores }: Props) {
  const { status, error, message, waiting, measuring, raw } = useWatched(listener.state);
  const { ready, source, tracks, shownTrack } = useWatched(player.state);
  const notes = useWatched(player.notes);
  const on = status === 'on';
  const singles = notes.filter((note) => note.single).length;
  const video = source === 'video';

  return (
    <>
      <h2>Listen to my guitar</h2>
      <p className="hint">
        Play along, and each note gets a color. The sound is analyzed on this device and is never recorded or sent. <strong>Wear headphones</strong>, or the
        microphone hears the music of the page too.
      </p>
      <button className={`button ${on ? '' : 'primary'}`} onClick={() => (status === 'off' ? void listener.start() : listener.stop())}>
        <Icon name="mic" /> {on ? 'Stop listening' : status === 'starting' ? 'Cancel' : 'Start listening'}
      </button>
      {status === 'starting' && (
        <p className="hint" role="status">
          Starting… If your browser or your computer asks about the microphone, allow it.
        </p>
      )}
      {error && (
        <p className="problem" role="alert">
          {error}
        </p>
      )}
      {on && !raw && <p className="problem">This browser goes on cleaning the sound as in a call. Notes may be lost. Another browser may work better.</p>}

      {on && <Tuner listener={listener} strings={tracks[shownTrack]?.strings ?? []} />}

      {singles === 0 ? (
        <p className="hint">This track has no single note that can be checked. Choose another one under Tracks.</p>
      ) : (
        <p className="hint" data-testid="judged">
          {singles === notes.length
            ? 'All the notes of this track are checked.'
            : `Only single notes are checked: ${singles} of ${notes.length} on this track. Chords are shown, but not judged in this version.`}
        </p>
      )}

      {on && singles > 0 && (
        <div className="stack">
          <button
            className={`button ${waiting ? 'on' : ''}`}
            aria-pressed={waiting !== null}
            disabled={!ready || video || measuring}
            title={video ? 'This works with the tablature sounds only' : undefined}
            onClick={() => (waiting ? listener.stopWaiting() : listener.startWaiting())}
          >
            Wait for each note
          </button>
          <p className="hint" data-testid="waiting">
            {waiting
              ? `Play ${nameOf(waiting.low)}${waiting.high - waiting.low >= 1 ? ` and bend it to ${nameOf(waiting.high)}` : ''}. The music moves on when it is heard.`
              : 'Press Play to play along, or let the music wait for you.'}
          </p>
        </div>
      )}
      {message && (
        <p className="hint" role="status">
          {message}
        </p>
      )}

      <Result listener={listener} />
      <Legend />
      <Adjust listener={listener} on={on} />
      <Scores scores={scores.filter((score) => score.track === shownTrack)} />
    </>
  );
}

function Tuner({ listener, strings }: { listener: Listener; strings: number[] }) {
  const { level, midi } = useWatched(listener.meter);
  // From −60 dB, a whisper, to 0 dB, the loudest possible.
  const filled = Math.min(100, Math.max(0, (level + 60) / 0.6));
  const cents = midi === null ? 0 : centsOff(midi);
  const nearest = midi === null ? null : strings.reduce<number | null>((best, string) => (best === null || Math.abs(string - midi) < Math.abs(best - midi) ? string : best), null);
  const stringNumber = nearest !== null && midi !== null && Math.abs(nearest - midi) < 1.5 ? strings.length - strings.indexOf(nearest) : null;
  return (
    <div className="tuner">
      <div className="level" role="meter" aria-label="Input level" aria-valuemin={-60} aria-valuemax={0} aria-valuenow={Math.round(Math.max(-60, Math.min(0, level)))}>
        <span className={level > -3 ? 'loud' : ''} style={{ width: `${filled}%` }} />
      </div>
      <div className="row">
        <strong data-testid="heard-note">{midi === null ? '–' : nameOf(midi)}</strong>
        <div className="needle" aria-hidden="true">
          {midi !== null && <span className={Math.abs(cents) <= 5 ? 'in-tune' : ''} style={{ left: `${50 + cents}%` }} />}
        </div>
        <span className="cents">{midi === null ? 'Play a note' : Math.abs(cents) <= 5 ? 'In tune' : `${Math.abs(Math.round(cents))} cents ${cents < 0 ? 'low' : 'high'}`}</span>
      </div>
      <p className="hint">
        {strings.length > 0 ? `Open strings: ${strings.map(nameOf).join(' ')}.` : ''} {stringNumber !== null && `Nearest: string ${stringNumber}.`}
      </p>
    </div>
  );
}

function Result({ listener }: { listener: Listener }) {
  const { tally } = useWatched(listener.state);
  if (!tally) return null;
  const percent = percentOf(tally);
  return (
    <div className="result" data-testid="result">
      <strong>{percent === null ? '–' : `${percent}%`}</strong>
      <span>{describe(tally)}</span>
    </div>
  );
}

function describe({ right, offTime, wrong, missed, unsure }: Tally): string {
  return [`${right} right`, `${offTime} early or late`, `${wrong} wrong`, `${missed} missed`, unsure > 0 ? `${unsure} not sure` : ''].filter(Boolean).join(', ');
}

function Legend() {
  return (
    <ul className="legend" aria-label="Colors">
      <li>
        <i className="mark right" /> Right
      </li>
      <li>
        <i className="mark early" /> Early
      </li>
      <li>
        <i className="mark late" /> Late
      </li>
      <li>
        <i className="mark wrong" /> Wrong
      </li>
      <li>
        <i className="mark missed" /> Missed, or not sure
      </li>
    </ul>
  );
}

/** Settings of the input and of the comparison. */
function Adjust({ listener, on }: { listener: Listener; on: boolean }) {
  const { settings, changeSettings } = useApp();
  const { lateness, measuring, device } = useWatched(listener.state);
  const [inputs, setInputs] = useState<InputDevice[]>([]);
  useEffect(() => {
    let current = true;
    const read = () =>
      void listInputs().then(
        (list) => {
          if (current) setInputs(list);
        },
        () => undefined,
      );
    read();
    navigator.mediaDevices?.addEventListener('devicechange', read);
    return () => {
      current = false;
      navigator.mediaDevices?.removeEventListener('devicechange', read);
    };
  }, [on]);

  const delay = settings.micDelay ?? USUAL_DELAY;
  const [draft, setDraft] = useState<string | null>(null);
  const commit = () => {
    const value = Number(draft);
    if (draft !== null && draft.trim() !== '' && value >= 0 && value <= 1000) changeSettings({ micDelay: Math.round(value) });
    setDraft(null);
  };
  const corrected = lateness === null ? null : Math.min(1000, Math.max(0, Math.round(delay + lateness * 1000)));

  return (
    <div className="stack adjust">
      {on && inputs.length > 0 && (
        <label className="stack">
          Input
          <select aria-label="Input" value={inputs.some((input) => input.id === device) ? device : inputs[0].id} disabled={measuring} onChange={(event) => changeSettings({ micDevice: event.target.value })}>
            {inputs.map((input) => (
              <option key={input.id} value={input.id}>
                {input.name}
              </option>
            ))}
          </select>
        </label>
      )}
      <label className="stack">
        Timing
        <select value={settings.timing} onChange={(event) => changeSettings({ timing: Number(event.target.value) })}>
          {options(TIMINGS, settings.timing, 'ms')}
        </select>
      </label>
      <label className="stack">
        Pitch
        <select value={settings.tuning} onChange={(event) => changeSettings({ tuning: Number(event.target.value) })}>
          {options(TUNINGS, settings.tuning, 'cents')}
        </select>
      </label>
      <label className="stack">
        Delay of the sound, in milliseconds
        <span className="row">
          <input
            type="text"
            inputMode="numeric"
            value={draft ?? delay}
            onChange={(event) => setDraft(event.target.value)}
            onBlur={commit}
            onKeyDown={(event) => {
              if (event.key === 'Enter') commit();
            }}
          />
          <button className="button small" disabled={!on || measuring} onClick={() => void listener.measureDelay()}>
            {measuring ? 'Listening…' : 'Measure'}
          </button>
        </span>
      </label>
      <p className="hint">
        {settings.micDelay === null && 'It was not measured yet, so notes may look early or late. '}
        Measure plays eight clicks for five seconds. Use the speakers, or hold one side of the headphones next to the microphone.
      </p>
      {lateness !== null && corrected !== null && Math.abs(lateness) >= 0.015 && (
        <div className="stack">
          <p className="hint">
            Your right notes came {Math.abs(Math.round(lateness * 1000))} ms {lateness > 0 ? 'late' : 'early'} in the last run. If you felt on the beat, correct the
            delay.
          </p>
          {corrected !== delay && (
            <button className="button small" onClick={() => changeSettings({ micDelay: corrected })}>
              Set the delay to {corrected} ms
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function options(choices: readonly (readonly [number, string])[], current: number, unit: string) {
  const all = choices.some(([value]) => value === current) ? choices : [...choices, [current, `${current} ${unit}`] as const];
  return all.map(([value, label]) => (
    <option key={value} value={value}>
      {label}
    </option>
  ));
}

function Scores({ scores }: { scores: Run[] }) {
  if (scores.length === 0) return null;
  const best = Math.max(...scores.map((score) => percentOf(score) ?? 0));
  return (
    <section>
      <h2>Scores on this track</h2>
      <p className="hint">Best: {best}%. The last {scores.length === 1 ? 'one' : Math.min(5, scores.length)}:</p>
      <ul className="scores" data-testid="scores">
        {scores
          .slice(-5)
          .reverse()
          .map((score) => (
            <li key={score.at}>
              <strong>{percentOf(score) ?? 0}%</strong>
              <span>
                Bars {score.firstBar + 1} to {score.lastBar + 1}, speed {Math.round(score.speed * 100)}%, {new Date(score.at).toLocaleDateString()}
              </span>
            </li>
          ))}
      </ul>
    </section>
  );
}
