import type { ListenerOptions } from '../practice/listener';
import type { Settings } from '../storage/types';

/** Delay taken when it was never measured, in milliseconds. */
export const USUAL_DELAY = 40;

export function listenerOptions(settings: Settings): ListenerOptions {
  return {
    device: settings.micDevice,
    delay: (settings.micDelay ?? USUAL_DELAY) / 1000,
    timing: settings.timing / 1000,
    pitch: settings.tuning / 100,
  };
}
