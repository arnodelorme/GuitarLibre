import type { Run } from '../practice/judge';
import type { TimePoint } from '../sync/timing';

export interface VideoLink {
  videoId: string;
  /** Video time, in seconds, at which bar 1 starts. */
  offset: number;
  /** Seconds of the score that pass in one second of the video. Above 1, the recording is faster. */
  tempo: number;
  /** Places of the tablature heard in the video while it played, in order. Empty until then. */
  points: readonly TimePoint[];
  /** Bar 1 was found by listening, or set by hand. */
  linedUp: boolean;
}

/** One song of the library, without its file. */
export interface Song {
  /** SHA-256 of the file, so the same file is never kept twice. */
  id: string;
  title: string;
  artist: string;
  fileName: string;
  /** Where the file came from, in the user's words. */
  source: string;
  /** What the user knows about the rights on the music. */
  license: string;
  favorite: boolean;
  addedAt: number;
  openedAt: number | null;
  videos: VideoLink[];
  /** The video in use, or null when the synthesizer plays. */
  activeVideo: string | null;
  track: number;
  speed: number;
  /** Last position, in MIDI ticks. */
  position: number;
  /** Results of playing with the microphone, the newest last. */
  scores: Run[];
}

/** Scores kept for each song. */
export const MAX_SCORES = 50;

export interface Settings {
  theme: 'system' | 'light' | 'dark';
  staves: 'both' | 'tab' | 'notation';
  zoom: number;
  volume: number;
  metronome: boolean;
  countIn: boolean;
  /** The words of the song are shown, when the file has them. */
  showWords: boolean;
  /** The steps of the search on a tablature site were shown once. */
  searchStepsSeen: boolean;
  /** Input chosen for the guitar. Empty for the usual one of the browser. */
  micDevice: string;
  /** Milliseconds between the music and the guitar in the input. Null until it is measured or typed. */
  micDelay: number | null;
  /** How far from the beat a note is still on time, in milliseconds. */
  timing: number;
  /** How far from the written pitch a note is still right, in cents. */
  tuning: number;
}

export const DEFAULT_SETTINGS: Settings = {
  theme: 'system',
  staves: 'both',
  zoom: 1,
  volume: 0.8,
  metronome: false,
  countIn: false,
  showWords: true,
  searchStepsSeen: false,
  micDevice: '',
  micDelay: null,
  timing: 100,
  tuning: 50,
};

export interface StoredFile {
  id: string;
  bytes: Uint8Array;
}
