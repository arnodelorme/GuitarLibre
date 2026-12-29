import { NoteDetector, type HeardNote, type Reading } from './detector';
import { median } from './pitch';

/** Sent to the worker: once with the port of the worklet, then when another track is chosen. */
export interface WorkerOrder {
  port?: MessagePort;
  sampleRate: number;
  lowestHertz: number;
}

/** What was heard since the last report, about 30 times per second. */
export interface Report {
  notes: HeardNote[];
  /** Every note that started before this time, on the clock of the samples, was already reported. */
  settled: number;
  /** What to add to a time of the samples to get seconds since 1970. */
  lead: number;
  meter: Meter;
}

/** For the level meter and the tuner. */
export interface Meter {
  /** dB below the loudest sound the input can carry. */
  level: number;
  /** The steady pitch, as a MIDI number with decimals. */
  midi: number | null;
}

const REPORT_SECONDS = 0.033;

let detector: NoteDetector | null = null;
let sampleRate = 48000;
let notes: HeardNote[] = [];
let readings: Reading[] = [];
let leads: { at: number; lead: number }[] = [];
let reported = 0;

const now = () => (performance.timeOrigin + performance.now()) / 1000;

function hear({ data }: MessageEvent<{ samples: Float32Array; first: number }>) {
  const { samples, first } = data;
  const time = (first + samples.length) / sampleRate;
  const at = now();
  // A block can come late, never early: the smallest lead is the true one.
  leads = leads.filter((entry) => entry.at > at - 5);
  leads.push({ at, lead: at - time });
  detector?.push(samples, first);
  if (!detector || Math.abs(time - reported) < REPORT_SECONDS) return;
  reported = time;
  const lead = leads.reduce((least, entry) => Math.min(least, entry.lead), Infinity);
  postMessage({ notes, settled: detector.settled, lead, meter: measure(time) } satisfies Report);
  notes = [];
}

function measure(time: number): Meter {
  readings = readings.filter((past) => past.time > time - 0.4);
  const level = readings.filter((past) => past.time > time - 0.1).reduce((most, past) => Math.max(most, past.level), -100);
  const pitches = readings.flatMap((past) => (past.midi === null ? [] : [past.midi]));
  return { level, midi: pitches.length >= 8 ? median(pitches) : null };
}

self.onmessage = ({ data }: MessageEvent<WorkerOrder>) => {
  sampleRate = data.sampleRate;
  readings = [];
  detector = new NoteDetector(
    sampleRate,
    data.lowestHertz,
    (note) => notes.push(note),
    (reading) => readings.push(reading),
  );
  if (data.port) data.port.onmessage = hear;
};
