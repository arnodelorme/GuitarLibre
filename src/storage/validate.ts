import { MAX_POINTS, normalizeOffset, normalizePoints, normalizeTempo } from '../sync/timing';
import type { Run } from '../practice/judge';
import { isVideoId } from '../sync/videoAddress';
import { DEFAULT_SETTINGS, MAX_SCORES, type Settings, type Song, type VideoLink } from './types';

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
  const points = value.points ?? [];
  if (!Array.isArray(points) || points.length > MAX_POINTS) throw new Error('points expected');
  return completeVideo({
    videoId: value.videoId,
    offset: normalizeOffset(number(value.offset, -1e6, 1e6)),
    tempo: value.tempo === undefined ? undefined : normalizeTempo(number(value.tempo, 0, 100)),
    points: normalizePoints(
      points.map((point: unknown) => {
        if (!isRecord(point)) throw new Error('point expected');
        return { at: number(point.at, 0, 1e6), score: number(point.score, 0, 1e6) };
      }),
    ),
    linedUp: value.linedUp === undefined ? undefined : flag(value.linedUp),
  });
}

/** A video kept by an earlier version may have no tempo, no points, and no word on whether it was lined up. */
export function completeVideo(video: Pick<VideoLink, 'videoId' | 'offset'> & Partial<VideoLink>): VideoLink {
  const { videoId, offset, tempo = 1, points = [], linedUp = offset !== 0 || tempo !== 1 } = video;
  return { videoId, offset, tempo, points, linedUp };
}

const TIME = 8.64e15;

function score(value: unknown): Run {
  if (!isRecord(value)) throw new Error('score expected');
  const count = (key: string) => Math.floor(number(value[key], 0, 1e6));
  return {
    at: number(value.at, 0, TIME),
    track: count('track'),
    speed: number(value.speed, 0.25, 2),
    firstBar: count('firstBar'),
    lastBar: count('lastBar'),
    right: count('right'),
    offTime: count('offTime'),
    wrong: count('wrong'),
    missed: count('missed'),
    unsure: count('unsure'),
  };
}

/** Rebuilds a song from untrusted data, field by field. Throws when one is wrong. */
export function toSong(value: unknown): Song {
  if (!isRecord(value)) throw new Error('song expected');
  if (typeof value.id !== 'string' || !/^[0-9a-f]{64}$/.test(value.id)) throw new Error('id expected');
  if (!Array.isArray(value.videos) || value.videos.length > 50) throw new Error('videos expected');
  const videos = value.videos.map(video);
  // Songs kept before the microphone existed have no scores.
  const scores = value.scores ?? [];
  if (!Array.isArray(scores) || scores.length > MAX_SCORES) throw new Error('scores expected');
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
    scores: scores.map(score),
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
    showWords: pick('showWords', isFlag),
    searchStepsSeen: pick('searchStepsSeen', isFlag),
    micDevice: pick('micDevice', (v) => typeof v === 'string' && v.length <= 500),
    micDelay: pick('micDelay', (v) => v === null || within(0, 1000)(v)),
    timing: pick('timing', within(20, 300)),
    tuning: pick('tuning', within(10, 100)),
  };
}
