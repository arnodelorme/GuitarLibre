import { ChromaMeter, type ChromaFrame } from './chroma';

/** Sent once to the worker, with the port of the worklet. */
export interface ChromaOrder {
  port: MessagePort;
  sampleRate: number;
}

export interface ChromaReport {
  frames: ChromaFrame[];
  /** What to add to a time of the samples to get seconds since 1970. */
  lead: number;
}

self.onmessage = ({ data }: MessageEvent<ChromaOrder>) => {
  const { port, sampleRate } = data;
  let frames: ChromaFrame[] = [];
  let leads: { at: number; lead: number }[] = [];
  const meter = new ChromaMeter(sampleRate, (frame) => frames.push(frame));
  port.onmessage = ({ data: { samples, first } }: MessageEvent<{ samples: Float32Array; first: number }>) => {
    const at = (performance.timeOrigin + performance.now()) / 1000;
    // A block can come late, never early: the smallest lead is the true one.
    leads = leads.filter((entry) => entry.at > at - 5);
    leads.push({ at, lead: at - (first + samples.length) / sampleRate });
    meter.push(samples, first);
    if (frames.length < 4) return;
    postMessage({ frames, lead: leads.reduce((least, entry) => Math.min(least, entry.lead), Infinity) } satisfies ChromaReport);
    frames = [];
  };
};
