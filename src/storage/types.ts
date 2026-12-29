export interface VideoLink {
  videoId: string;
  /** Video time, in seconds, at which bar 1 starts. */
  offset: number;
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
}

export interface Settings {
  theme: 'system' | 'light' | 'dark';
  staves: 'both' | 'tab' | 'notation';
  zoom: number;
  volume: number;
  metronome: boolean;
  countIn: boolean;
  /** The steps of the search on a tablature site were shown once. */
  searchStepsSeen: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  theme: 'system',
  staves: 'both',
  zoom: 1,
  volume: 0.8,
  metronome: false,
  countIn: false,
  searchStepsSeen: false,
};

export interface StoredFile {
  id: string;
  bytes: Uint8Array;
}
