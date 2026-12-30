import type * as alphaTab from '@coderline/alphatab';

/** A written note, or several written for the same moment. */
export interface ExpectedNote {
  /** Names of the notes in the drawn music. */
  ids: number[];
  /** Position when played, in MIDI ticks. Repeated bars give one entry per pass. */
  tick: number;
  /** Seconds in the score at its written tempo. */
  time: number;
  /** Pitches accepted, as MIDI numbers. They differ when the note is bent. */
  low: number;
  high: number;
  /** One single note, which can be judged. False for chords and grace notes. */
  single: boolean;
  /** Another written note still sounds. A wrong pitch is then too uncertain to be called wrong. */
  crowded: boolean;
}

type Lookup = Pick<alphaTab.midi.MidiTickLookup, 'masterBars' | 'getRelativeBeatPlaybackRange' | 'tickToTime'>;

/** How long a note that is left ringing is taken to sound, in ticks (4 quarter notes). */
const LET_RING = 3840;

/** One beat each time it is played, with the notes that are plucked on it. */
function* playedBeats(track: alphaTab.model.Track, lookup: Lookup) {
  if (track.isPercussion) return;
  for (const pass of lookup.masterBars) {
    for (const staff of track.staves) {
      for (const voice of staff.bars[pass.masterBar.index]?.voices ?? []) {
        for (const beat of voice.beats) {
          const range = lookup.getRelativeBeatPlaybackRange(beat);
          // Tied notes sound on without a new attack, and dead notes have no pitch.
          const notes = beat.notes.filter((note) => !note.isTieDestination && !note.isDead);
          if (!range || notes.length === 0) continue;
          yield { beat, notes, tick: pass.start + range.startTick, length: range.endTick - range.startTick };
        }
      }
    }
  }
}

/** Every note to play on one track, in the order of time, with repeats written out. */
export function expectedNotes(track: alphaTab.model.Track, lookup: Lookup): ExpectedNote[] {
  const played = new Map<number, { notes: alphaTab.model.Note[]; end: number; grace: boolean }>();
  for (const { beat, notes, tick, length } of playedBeats(track, lookup)) {
    const together = played.get(tick) ?? { notes: [], end: tick, grace: false };
    together.notes.push(...notes);
    together.end = Math.max(together.end, ...notes.map((note) => tick + soundsFor(note, length)));
    together.grace ||= beat.graceType !== 0;
    played.set(tick, together);
  }
  let ringing = 0;
  return [...played.entries()]
    .sort(([a], [b]) => a - b)
    .map(([tick, { notes, end, grace }]) => {
      const pitches = notes.flatMap(pitchRange);
      const crowded = ringing > tick + 1;
      ringing = Math.max(ringing, end);
      return {
        ids: notes.map((note) => note.id),
        tick,
        time: lookup.tickToTime(tick, false) / 1000,
        low: Math.min(...pitches),
        high: Math.max(...pitches),
        single: notes.length === 1 && !grace,
        crowded,
      };
    });
}

/** A note as it sounds, in seconds of the score at its written tempo. */
export interface SoundingNote {
  time: number;
  end: number;
  midi: number;
}

/** Everything that sounds on all the tracks but the drums, in no order, with repeats written out. */
export function soundingNotes(tracks: readonly alphaTab.model.Track[], lookup: Lookup): SoundingNote[] {
  const seconds = (tick: number) => lookup.tickToTime(tick, false) / 1000;
  return tracks.flatMap((track) =>
    [...playedBeats(track, lookup)].flatMap(({ notes, tick, length }) =>
      notes.map((note) => ({ time: seconds(tick), end: seconds(tick + soundsFor(note, length)), midi: note.realValue })),
    ),
  );
}

function soundsFor(note: alphaTab.model.Note, duration: number): number {
  let ticks = duration;
  for (let tied = note.tieDestination; tied && ticks < 1e6; tied = tied.tieDestination) ticks += tied.beat.playbackDuration;
  return note.isLetRing ? Math.max(ticks, LET_RING) : ticks;
}

/** The lowest and highest pitch of a note. Bends are written in quarter tones. */
function pitchRange(note: alphaTab.model.Note): number[] {
  const pitch = note.realValue;
  const bends = [...(note.bendPoints ?? []), ...(note.beat.whammyBarPoints ?? [])].map((point) => point.value / 2);
  return [pitch, ...bends.map((bend) => pitch + bend), ...(note.isTrill ? [note.trillValue] : [])];
}
