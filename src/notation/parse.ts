import * as alphaTab from '@coderline/alphatab/core';
import { MAX_FILE_BYTES, MAX_UNPACKED_BYTES } from './limits';

export type ImportProblem = 'empty' | 'too-large' | 'unreadable' | 'no-music' | 'timeout';

/** A file that cannot be opened, with a message meant for the user. */
export class ImportError extends Error {
  readonly problem: ImportProblem;

  constructor(problem: ImportProblem, fileName: string) {
    super(messageFor(problem, fileName));
    this.name = 'ImportError';
    this.problem = problem;
  }
}

function messageFor(problem: ImportProblem, name: string): string {
  switch (problem) {
    case 'empty':
      return `“${name}” is empty.`;
    case 'too-large':
      return `“${name}” is larger than ${MAX_FILE_BYTES / 1024 / 1024} MB, which is too large for a tablature.`;
    case 'unreadable':
      return `“${name}” could not be read as a tablature. It may be damaged, or of another kind. GuitarLibre opens Guitar Pro, MusicXML, Capella and alphaTex files.`;
    case 'no-music':
      return `“${name}” was read, but it holds no music.`;
    case 'timeout':
      return `“${name}” took too long to read and was given up. It may be damaged.`;
  }
}

export interface ScoreSummary {
  title: string;
  artist: string;
  copyright: string;
  bars: number;
  tracks: string[];
}

export function checkSize(size: number, fileName: string): void {
  if (size === 0) throw new ImportError('empty', fileName);
  if (size > MAX_FILE_BYTES) throw new ImportError('too-large', fileName);
}

/** Reads a file completely and says what is in it. Throws an ImportError when it cannot be used. */
export function summarize(bytes: Uint8Array, fileName: string): ScoreSummary {
  checkSize(bytes.byteLength, fileName);
  const settings = new alphaTab.Settings();
  settings.importer.maxDecodingBufferSize = MAX_UNPACKED_BYTES;
  let score: alphaTab.model.Score;
  try {
    score = alphaTab.importer.ScoreLoader.loadScoreFromBytes(bytes, settings);
  } catch {
    throw new ImportError('unreadable', fileName);
  }
  if (!hasNotes(score)) {
    throw new ImportError('no-music', fileName);
  }
  return {
    title: clean(score.title),
    artist: clean(score.artist),
    copyright: clean(score.copyright),
    bars: score.masterBars.length,
    tracks: score.tracks.map((track) => clean(track.name)),
  };
}

/** The text reader of alphaTab accepts some noise as an empty song, so a note is asked for. */
function hasNotes(score: alphaTab.model.Score): boolean {
  return score.tracks.some((track) =>
    track.staves.some((staff) => staff.bars.some((bar) => bar.voices.some((voice) => voice.beats.some((beat) => beat.notes.length > 0)))),
  );
}

/** One line of plain text of a reasonable length. */
function clean(text: string | undefined): string {
  return (text ?? '').replace(/[\p{Cc}\s]+/gu, ' ').trim().slice(0, 300);
}
