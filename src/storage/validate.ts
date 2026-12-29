import { normalizeOffset } from '../sync/timing';
import { isVideoId } from '../sync/videoAddress';
import { DEFAULT_SETTINGS, type Settings, type Song, type VideoLink } from './types';

type Loose = Record<string, unknown>;

export function isRecord(value: unknown): value is Loose {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function text(value: unknown, limit: number): string {
  if (typeof value !== 'string') throw new Error('text expected');
  return value.slice(0, limit);
}

function number(value: unknown, low: number, high: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < low || value > high) throw new Error('number out of range');
  return value;
}

function flag(value: unknown): boolean {
  if (typeof value !== 'boolean') throw new Error('true or false expected');
  return value;
}

function video(value: unknown): VideoLink {
  if (!isRecord(value) || !isVideoId(value.videoId)) throw new Error('video expected');
  return { videoId: value.videoId, offset: normalizeOffset(number(value.offset, -1e6, 1e6)) };
}

const TIME = 8.64e15;

/** Rebuilds a song from untrusted data, field by field. Throws when one is wrong. */
export function toSong(value: unknown): Song {
  if (!isRecord(value)) throw new Error('song expected');
  if (typeof value.id !== 'string' || !/^[0-9a-f]{64}$/.test(value.id)) throw new Error('id expected');
  if (!Array.isArray(value.videos) || value.videos.length > 50) throw new Error('videos expected');
  const videos = value.videos.map(video);
  const active = value.activeVideo;
  return {
    id: value.id,
    title: text(value.title, 300),
    artist: text(value.artist, 300),
    fileName: text(value.fileName, 300),
    source: text(value.source, 2000),
    license: text(value.license, 2000),
    favorite: flag(value.favorite),
    addedAt: number(value.addedAt, 0, TIME),
    openedAt: value.openedAt === null ? null : number(value.openedAt, 0, TIME),
    videos,
    activeVideo: videos.some((link) => link.videoId === active) ? (active as string) : null,
    track: Math.floor(number(value.track, 0, 1000)),
    speed: number(value.speed, 0.25, 2),
    position: Math.floor(number(value.position, 0, 1e9)),
  };
}

/** Settings from untrusted data. A wrong one falls back to its default. */
export function toSettings(value: unknown): Settings {
  const given = isRecord(value) ? value : {};
  const pick = <T>(key: keyof Settings, valid: (v: unknown) => boolean) => (valid(given[key]) ? given[key] : DEFAULT_SETTINGS[key]) as T;
  const within = (low: number, high: number) => (v: unknown) => typeof v === 'number' && v >= low && v <= high;
  const isFlag = (v: unknown) => typeof v === 'boolean';
  return {
    theme: pick('theme', (v) => v === 'system' || v === 'light' || v === 'dark'),
    staves: pick('staves', (v) => v === 'both' || v === 'tab' || v === 'notation'),
    zoom: pick('zoom', within(0.5, 2)),
    volume: pick('volume', within(0, 1)),
    metronome: pick('metronome', isFlag),
    countIn: pick('countIn', isFlag),
    searchStepsSeen: pick('searchStepsSeen', isFlag),
  };
}
