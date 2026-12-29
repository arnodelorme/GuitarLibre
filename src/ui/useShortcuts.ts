import { useEffect } from 'react';
import type { ScorePlayer } from '../notation/scorePlayer';
import { useApp } from './context';
import { SPEEDS } from './speeds';

export function toggleFullScreen() {
  if (document.fullscreenElement) void document.exitFullscreen();
  else void document.documentElement.requestFullscreen?.().catch(() => undefined);
}

export function useShortcuts(player: ScorePlayer) {
  const { changeSettings } = useApp();
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey || document.querySelector('dialog[open]')) return;
      const target = event.target instanceof HTMLElement ? event.target : null;
      if (target?.matches('input:not([type=range]):not([type=radio]), textarea, select')) return;
      const onControl = target?.matches('input[type=range], input[type=radio]') ?? false;
      const { speed, source, metronome, countIn } = player.state.get();
      const changeSpeed = (step: number) => {
        if (source === 'video') return;
        const index = SPEEDS.findIndex((value) => value >= speed - 1e-6);
        player.setSpeed(SPEEDS[Math.min(SPEEDS.length - 1, Math.max(0, index + step))]);
      };
      const actions: Record<string, (() => void) | undefined> = {
        // A button reached with the keyboard keeps its own space bar.
        ' ': target?.matches('button:focus-visible, a:focus-visible') ? undefined : () => player.playPause(),
        l: () => player.toggleLoop(),
        ArrowLeft: onControl ? undefined : () => player.step(-1),
        ArrowRight: onControl ? undefined : () => player.step(1),
        Home: onControl ? undefined : () => player.rewind(),
        '-': () => changeSpeed(-1),
        '+': () => changeSpeed(1),
        '=': () => changeSpeed(1),
        m: () => {
          if (source === 'video') return;
          player.setMetronome(!metronome);
          changeSettings({ metronome: !metronome });
        },
        c: () => {
          if (source === 'video') return;
          player.setCountIn(!countIn);
          changeSettings({ countIn: !countIn });
        },
        f: toggleFullScreen,
      };
      const action = actions[event.key.length === 1 ? event.key.toLowerCase() : event.key];
      if (!action || (event.repeat && event.key === ' ')) return;
      event.preventDefault();
      action();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [player, changeSettings]);
}
