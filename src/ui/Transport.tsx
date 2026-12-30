import { useState } from 'react';
import type { ScorePlayer } from '../notation/scorePlayer';
import { useApp } from './context';
import { useWatched } from './hooks';
import { Icon } from './icons';
import { SPEEDS, VIDEO_SPEEDS } from './speeds';
import { toggleFullScreen } from './useShortcuts';
import { WordStrip } from './WordStrip';

function clock(seconds: number): string {
  const whole = Math.max(0, Math.floor(seconds));
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
}

export function Transport({ player }: { player: ScorePlayer }) {
  const { settings, changeSettings } = useApp();
  const hasWords = (useWatched(player.words)?.lines.length ?? 0) > 0;
  const { ready, playing, speed, loop, bars, metronome, countIn, volume, source, tempo } = useWatched(player.state);
  const video = source === 'video';
  const speeds = video ? VIDEO_SPEEDS : SPEEDS;

  return (
    <div className="transport" role="region" aria-label="Playback">
      {hasWords && settings.showWords && <WordStrip player={player} />}
      <SeekBar player={player} />
      <div className="controls">
        <div className="group main">
          <button className="icon-button" aria-label="Back to the start" title="Back to the start (Home)" disabled={!ready} onClick={() => player.rewind()}>
            <Icon name="rewind" />
          </button>
          <button className="play" aria-label={playing ? 'Pause' : 'Play'} title="Play or pause (Space)" disabled={!ready} onClick={() => player.playPause()}>
            <Icon name={playing ? 'pause' : 'play'} />
          </button>
          <PositionText player={player} />
        </div>

        <label className="group" title="Speed (− and +)">
          <span className="label">Speed</span>
          <select aria-label="Speed" value={speed} onChange={(event) => player.setSpeed(Number(event.target.value))}>
            {[...new Set([...speeds, speed])]
              .sort((a, b) => a - b)
              .map((value) => (
                <option key={value} value={value}>
                  {Math.round(value * 100)}%
                </option>
              ))}
          </select>
          <span className="tempo">{Math.round(tempo * speed)} bpm</span>
        </label>

        <div className="group" role="group" aria-label="Loop">
          <button className={`button loop ${loop.on ? 'on' : ''}`} aria-label="Loop" aria-pressed={loop.on} title={loop.on ? 'Stop the loop (L)' : 'Loop (L)'} disabled={!ready} onClick={() => player.toggleLoop()}>
            <Icon name="loop" /> {loop.on ? 'Loop is on' : 'Loop'}
          </button>
          <BarInput label="First bar of the loop" value={loop.first} bars={bars} onCommit={(bar) => player.setLoop(loop.on, bar, Math.max(bar, loop.last))} />
          <span>to</span>
          <BarInput label="Last bar of the loop" value={loop.last} bars={bars} onCommit={(bar) => player.setLoop(loop.on, Math.min(bar, loop.first), bar)} />
        </div>

        <div className="group">
          <button
            className={`icon-button ${metronome && !video ? 'on' : ''}`}
            aria-pressed={metronome}
            aria-label="Metronome"
            title={video ? 'The metronome works with the tablature sounds only' : 'Metronome (M)'}
            disabled={video}
            onClick={() => {
              player.setMetronome(!metronome);
              changeSettings({ metronome: !metronome });
            }}
          >
            <Icon name="metronome" />
          </button>
          <button
            className={`icon-button ${countIn && !video ? 'on' : ''}`}
            aria-pressed={countIn}
            aria-label="Count-in"
            title={video ? 'The count-in works with the tablature sounds only' : 'Count one bar before playing (C)'}
            disabled={video}
            onClick={() => {
              player.setCountIn(!countIn);
              changeSettings({ countIn: !countIn });
            }}
          >
            <Icon name="count" />
          </button>
          {hasWords && (
            <button
              className={`icon-button ${settings.showWords ? 'on' : ''}`}
              aria-pressed={settings.showWords}
              aria-label="Words of the song"
              title={settings.showWords ? 'Hide the words of the song' : 'Show the words of the song'}
              onClick={() => changeSettings({ showWords: !settings.showWords })}
            >
              <Icon name="words" />
            </button>
          )}
          {document.fullscreenEnabled && (
            <button className="icon-button" aria-label="Full screen" title="Full screen (F)" onClick={toggleFullScreen}>
              <Icon name="full" />
            </button>
          )}
        </div>

        <label className="group volume" title="Volume">
          <Icon name="volume" />
          <input
            type="range"
            min="0"
            max="1"
            step="0.05"
            aria-label="Volume"
            value={volume}
            onChange={(event) => player.setVolume(Number(event.target.value))}
            onPointerUp={() => changeSettings({ volume: player.state.get().volume })}
            onKeyUp={() => changeSettings({ volume: player.state.get().volume })}
          />
        </label>
      </div>
    </div>
  );
}

function SeekBar({ player }: { player: ScorePlayer }) {
  const { bar, tick, endTick } = useWatched(player.position);
  return (
    <input
      className="seek"
      type="range"
      min="0"
      max={endTick || 1}
      step="1"
      value={tick}
      aria-label="Position in the song"
      aria-valuetext={`Bar ${bar + 1}`}
      style={{ '--done': `${endTick > 0 ? (tick / endTick) * 100 : 0}%` } as React.CSSProperties}
      onChange={(event) => player.seekTick(Number(event.target.value))}
    />
  );
}

function PositionText({ player }: { player: ScorePlayer }) {
  const { bars } = useWatched(player.state);
  const { bar, time, endTime } = useWatched(player.position);
  return (
    <span className="position">
      <strong data-testid="bar">
        Bar {bar + 1} / {bars}
      </strong>
      <span>
        {clock(time)} / {clock(endTime)}
      </span>
    </span>
  );
}

interface BarInputProps {
  label: string;
  /** From 0, shown from 1. */
  value: number;
  bars: number;
  onCommit(bar: number): void;
}

function BarInput({ label, value, bars, onCommit }: BarInputProps) {
  const [draft, setDraft] = useState<string | null>(null);
  const commit = () => {
    if (draft === null) return;
    setDraft(null);
    const bar = Number(draft);
    if (Number.isInteger(bar) && bar >= 1 && bar <= bars) onCommit(bar - 1);
  };
  return (
    <input
      className="bar-input"
      type="text"
      inputMode="numeric"
      aria-label={label}
      value={draft ?? value + 1}
      onFocus={(event) => event.target.select()}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key === 'Enter') commit();
      }}
    />
  );
}
