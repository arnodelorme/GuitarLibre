import * as alphaTab from '@coderline/alphatab/core';

/** One line of the song, at the place where it is sung. Repeated bars give one entry per pass. */
export interface WordLine {
  text: string;
  /** Position of its first word when played, in MIDI ticks. */
  tick: number;
  /** End of its last note. */
  end: number;
}

export interface SongWords {
  /** The track that holds the words. Empty when there are none. */
  track: string;
  lines: WordLine[];
}

type Lookup = Pick<alphaTab.midi.MidiTickLookup, 'masterBars' | 'getRelativeBeatPlaybackRange'>;

/** A syllable, a word or a whole line, as it is written on one beat. */
interface Piece {
  /** Clean text, with a space at its end when the file has one there. */
  text: string;
  tick: number;
  end: number;
  /** Silence just before, in ticks. */
  rest: number;
  /** Belongs to the same word as the piece before. */
  glued: boolean;
  /** The file says that a line starts here. */
  starts: boolean;
  /** How many times the music has gone back or ahead before it: a repeat starts a new line. */
  jumps: number;
}

const QUARTER = 960;
const BAR = 4 * QUARTER;
/** Longest text taken from one beat, and longest line made of several. */
const MAX_PIECE = 200;
const MAX_LINE = 60;
/** Pieces read from one voice, against files made to exhaust the page. */
const MAX_PIECES = 20_000;
/** Longest verse searched for its line breaks. */
const MAX_VERSE = 50_000;

/** The words of the song in this file, in time. The voice with the most words is taken. */
export function songWords(score: alphaTab.model.Score, lookup: Lookup): SongWords {
  let best: SongWords = { track: '', lines: [] };
  let most = 0;
  for (const track of score.tracks) {
    for (const staff of track.staves) {
      const voices = Math.max(0, ...staff.bars.slice(0, 1000).map((bar) => bar.voices.length));
      for (let voice = 0; voice < voices; voice++) {
        for (const pieces of [lyricsOf(staff, voice, lookup), textsOf(track, staff, voice, lookup)]) {
          const lines = toLines(pieces);
          const count = lines.reduce((sum, line) => sum + line.text.split(' ').length, 0);
          if (count <= most) continue;
          most = count;
          best = { track: oneLine(track.name).trim().slice(0, 100), lines };
        }
      }
    }
  }
  return best;
}

/** What to show at a position: the line being sung, and the one after it. */
export function linesAt(lines: readonly WordLine[], tick: number): { now: string; next: string } {
  let low = 0;
  let high = lines.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (lines[middle].tick <= tick) low = middle + 1;
    else high = middle;
  }
  const last = lines[low - 1];
  // A line stays a little after its last note, but not through a long solo.
  return { now: last && tick < last.end + BAR ? last.text : '', next: lines[low]?.text ?? '' };
}

/** The beats of one voice each time they are played, in the order of time. */
function* playedBeats(staff: alphaTab.model.Staff, voice: number, lookup: Lookup) {
  const passes = new Map<number, number>();
  let jumps = 0;
  let expected = 0;
  for (const { masterBar, start } of lookup.masterBars) {
    if (masterBar.index !== expected) jumps++;
    expected = masterBar.index + 1;
    const pass = passes.get(masterBar.index) ?? 0;
    passes.set(masterBar.index, pass + 1);
    const beats = staff.bars[masterBar.index]?.voices[voice]?.beats ?? [];
    for (const beat of beats) {
      const range = lookup.getRelativeBeatPlaybackRange(beat);
      if (range) yield { beat, beats, pass, jumps, tick: start + range.startTick, end: start + range.endTick };
    }
  }
}

/** Real lyrics, by syllable: Guitar Pro 4 and later, MusicXML, Capella and alphaTex. */
function lyricsOf(staff: alphaTab.model.Staff, voice: number, lookup: Lookup): Piece[] {
  const verses = (staff.lyrics ?? []).filter((verse) => verse.voice === voice);
  if (verses.length === 0) return [];
  const starts = new Map(verses.map((verse) => [verse, lineStarts(verse)]));
  const pieces: Piece[] = [];
  let verse: alphaTab.model.Lyrics | undefined;
  let chosen: readonly alphaTab.model.Beat[] = [];
  let glued = false;
  let sungUntil = 0;
  for (const { beat, beats, pass, jumps, tick, end } of playedBeats(staff, voice, lookup)) {
    if (beat === beats[0] || beats !== chosen) {
      chosen = beats;
      const sung = verses.filter((one) => beats.some((other) => one.getSyllableAt(other) !== ''));
      // The second verse is sung the second time. A chorus is often written once, in the first.
      const wanted = verses[pass];
      const next = sung.includes(wanted) ? wanted : (sung.filter((one) => verses.indexOf(one) < pass).pop() ?? sung[0] ?? verse);
      if (next !== verse) glued = false;
      verse = next;
    }
    if (!verse) continue;
    const text = oneLine(verse.getSyllableAt(beat)).trim().slice(0, MAX_PIECE);
    const hyphen = verse.getConnectorAt(beat) === alphaTab.model.LyricsConnector.Hyphen;
    if (text) {
      if (pieces.length === MAX_PIECES) break;
      const starting = starts.get(verse)!.has(verse.getSyllableIndex(beat));
      pieces.push({ text, tick, end, rest: Math.max(0, tick - sungUntil), glued, starts: starting, jumps });
      glued = hyphen;
    } else if (hyphen) glued = true;
    if (!beat.isRest) sungUntil = end;
    if (pieces.length > 0 && !beat.isRest) pieces[pieces.length - 1].end = end;
  }
  return pieces;
}

/** The syllables that start a line of the text, when it is written in lines. */
function lineStarts(verse: alphaTab.model.Lyrics): Set<number> {
  const starts = new Set<number>();
  const { text } = verse;
  if (text.length > MAX_VERSE) return starts;
  const before = new alphaTab.model.Lyrics();
  for (const { index } of [...text.matchAll(/[\r\n]+/g)].slice(0, 1000)) {
    before.text = text.slice(0, index);
    starts.add(before.syllableCount);
  }
  return starts;
}

/** Texts written over the notes of a voice, as in many Guitar Pro 3 files. Nothing for an instrument. */
function textsOf(track: alphaTab.model.Track, staff: alphaTab.model.Staff, voice: number, lookup: Lookup): Piece[] {
  if (staff.isPercussion) return [];
  const written = staff.bars.flatMap((bar) => bar.voices[voice]?.beats ?? []);
  const texts = written.flatMap((beat) => (beat.text ? [beat.text] : []));
  const isMark = markFinder(texts);
  const words = texts.filter((text) => !isMark(text));
  if (!(isVoiceName(track.name) ? words.length >= 3 : readsLikeWords(words) && isOneNoteAtATime(written))) return [];

  const pieces: Piece[] = [];
  let sungUntil = 0;
  for (const { beat, jumps, tick, end } of playedBeats(staff, voice, lookup)) {
    const last = pieces[pieces.length - 1];
    if (beat.text && !isMark(beat.text)) {
      if (pieces.length === MAX_PIECES) break;
      const text = oneLine(beat.text).trimStart().slice(0, MAX_PIECE);
      const hyphened = last !== undefined && /\p{L}-$/u.test(last.text) && /^\p{Ll}/u.test(text);
      if (hyphened) last.text = last.text.slice(0, -1);
      pieces.push({ text, tick, end, rest: Math.max(0, tick - sungUntil), glued: hyphened, starts: false, jumps });
    } else if (last && !beat.isRest) last.end = end;
    if (!beat.isRest) sungUntil = end;
  }
  return pieces;
}

/** Puts syllables and words together into lines that are pleasant to read. */
function toLines(pieces: readonly Piece[]): WordLine[] {
  const lines: WordLine[] = [];
  const inLines = pieces.some((piece) => piece.starts);
  let line: WordLine | null = null;
  // In this line, the author wrote the spaces: pieces without one belong to the same word.
  let spaced = false;
  let before: Piece | null = null;
  for (const piece of pieces) {
    const text = piece.text.trim();
    const jumped = before !== null && piece.jumps !== before.jumps;
    const glued: boolean = piece.glued || (spaced && before !== null && /^\S+$/.test(before.text) && /^\p{Ll}/u.test(text));
    if (line && before && !jumped && (glued || !breaksBefore(piece, before, line.text, inLines))) {
      line.text += glued ? text : ` ${text}`;
      line.end = piece.end;
    } else {
      line = { text, tick: piece.tick, end: piece.end };
      lines.push(line);
      spaced = false;
    }
    spaced ||= /\s$/.test(piece.text);
    before = piece;
  }
  return lines.filter((one) => /[\p{L}\p{N}]/u.test(one.text));
}

function breaksBefore(piece: Piece, before: Piece, line: string, inLines: boolean): boolean {
  if (piece.starts || line.length + piece.text.length >= MAX_LINE || piece.tick - before.tick >= 2 * BAR) return true;
  if (inLines && line.length < MAX_LINE / 2) return false;
  if (piece.rest >= QUARTER) return true;
  if (line.length >= 16 && piece.rest >= QUARTER / 4) return true;
  const capital = /^["“«(]?\p{Lu}(?!['’´ ]|$)/u.test(piece.text);
  if (capital && line.length >= 20 && /\S\s+\S/.test(piece.text)) return true;
  return line.length >= 36 && (capital || /[.,;:!?]["”»)]?$/.test(line));
}

/** One line of plain text. The space at its end is kept. */
function oneLine(text: string): string {
  // Control characters, marks that turn the direction of the text, and the sign that joins two vowels.
  return text.slice(0, 10 * MAX_PIECE).replace(/[\p{Cc}\p{Zl}\p{Zp}\u200b\u200e\u200f\u202a-\u202e\u2066-\u2069\ufeff‿\s]+/gu, ' ');
}

const VOICE_NAMES = /(^|\P{L})(voix|voices?|vocals?|vocalist|vox|chants?|chanteu(r|se)|singer|singing|sings?|lyrics?|words|paroles|voz|voces|canto|cantante|letra|voce|gesang|stimme|zang|wokal|вокал|голос)(?!\p{L})/iu;

function isVoiceName(name: string): boolean {
  return VOICE_NAMES.test(name.slice(0, 200));
}

/** On a track that is not named as a voice, the texts must be many, different, and made of real words. */
function readsLikeWords(texts: readonly string[]): boolean {
  const different = new Set(texts.map((text) => text.trim().toLowerCase()));
  const long = texts.filter((text) => /\p{L}{3}/u.test(text));
  return texts.length >= 12 && different.size >= 8 && long.length >= texts.length / 2;
}

function isOneNoteAtATime(beats: readonly alphaTab.model.Beat[]): boolean {
  const played = beats.filter((beat) => beat.notes.length > 0);
  return played.length > 0 && played.filter((beat) => beat.notes.length === 1).length >= played.length * 0.8;
}

const CHORD = /^[A-G][#b♯♭]?(maj|min|dim|aug|sus|add|omit|no|[mM°ø+Δ\-#b♯♭()\d])*(\/[A-G][#b♯♭]?)?\*?$/;
/** Chord names that are words too. */
const WORD_CHORDS = new Set(['A', 'Am']);
const NUMBERED = String.raw`[\s\d.:x*]*`;
/** Marks for the player, whole texts only: “let ring” is one, “let ring out the bells” is not. */
const MARKS = new RegExp(
  `^(${[
    String.raw`l(et|\.)? ?r(ing|\.)`,
    String.raw`p\.? ?m\.?`,
    'palm[ -]?mut(e|ed|ing)',
    String.raw`capo\b.*`,
    String.raw`(standard |drop(ped)? |open )?tun(ing|ed)\b.*`,
    'drop(ped)? [a-g][#b]?',
    String.raw`(half|full|slight|1/2|1/4|1 1/2)[ -](step|bend|release).*`,
    String.raw`(w/ ?|with (the )?|w )(fingers?|pick|slide|bar|bottleneck|(light |heavy )?(dist(ortion)?|overdrive)|delay|wah|chorus|clean|mute)\b.*`,
    String.raw`(nat(ural)?|art(ificial)?|pinch)?\.? ?harm(onics?)?\.?`,
    String.raw`[nap]\.? ?h\.?`,
    'vib(rato)?|trem(olo)?( pick(ing)?)?|staccato|legato|arpeggio|pizz(icato)?|glissando|gliss|pull[ -]?offs?|hammer[ -]?ons?',
    String.raw`rit(ard(ando)?|enuto)?|rall(entando)?|accel(erando)?|a tempo|ad lib(itum)?|cresc(endo)?|decresc(endo)?|dim(inuendo)?|p{1,3}|m[pf]|f{1,3}`,
    'fade[ -]?(in|out)|tacet|n\\.? ?c\\.?|no chord',
    String.raw`d\. ?[cs]\.?( al (fine|coda))?|da capo.*|dal segno.*|(to )?coda|segno`,
    String.raw`repeat\b.*(times?|x)|(\d+ ?x|x ?\d+|\d+ times)`,
    String.raw`(gtr|guit(ar|are)|bass|basse|drums?|batterie|piano|keyboards?)\.?( (solo|fill|riff|enters?|in|out))?`,
    String.raw`(tab(bed|lature)?|transcribed|arranged|written|words|music|lyrics)( and \w+)? by\b.*`,
    String.raw`.*(https?://|www\.|@\w+\.).*`,
  ].join('|')})${NUMBERED}$`,
  'i',
);
/** Parts of a song. “Bridge” alone is one, “bridge” may be sung. */
const PARTS = new RegExp(
  String.raw`^(intro(duction)?|verse|(pre|post)?[ -]?chorus|refrain|couplet|bridge|pont|solo|(guitar|bass|drum) solo|outro|interlude|instrumental|riff|break|ending|end|fin|hook|theme|part|section|strophe|estribillo|estrofa|puente)( [A-Z])?${NUMBERED}$`,
  'i',
);

/** Tells the texts for the player from the words. A lone “A” is a chord only among other chords. */
function markFinder(texts: readonly string[]): (text: string) => boolean {
  const tokens = (text: string) => text.split(/[\s,|–-]+/).filter(Boolean);
  const isChords = (text: string) => tokens(text).length > 0 && tokens(text).every((token) => CHORD.test(token));
  const bare = (text: string) => oneLine(text).trim();
  const amongChords = texts.some((text) => isChords(bare(text)) && !tokens(bare(text)).every((token) => WORD_CHORDS.has(token)));
  return (raw) => {
    const text = bare(raw);
    if (!/\p{L}/u.test(text)) return true;
    if (isChords(text)) return amongChords || !tokens(text).every((token) => WORD_CHORDS.has(token));
    const inner = text.replace(/^[[({<*\-–.\s]+|[\])}>*\-–.:\s]+$/g, '');
    if (MARKS.test(inner)) return true;
    return PARTS.test(inner) && (inner !== text || /^\p{Lu}/u.test(inner));
  };
}
