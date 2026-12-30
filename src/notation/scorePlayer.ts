import * as alphaTab from '@coderline/alphatab';
import { barAtTick, barsOfRange, rangeOfBars, type BarSpan, type TickRange } from './bars';
import { expectedNotes, soundingNotes, type ExpectedNote, type SoundingNote } from './expected';
import { Watched } from '../watched';
import { MAX_UNPACKED_BYTES } from './limits';
import { songWords, type SongWords } from './songWords';

export type Staves = 'both' | 'tab' | 'notation';
export type Shade = 'light' | 'dark';

export interface TrackInfo {
  index: number;
  name: string;
  details: string;
  mute: boolean;
  solo: boolean;
  /** Factor on the volume written in the file, 1 leaves it unchanged. */
  volume: number;
  /** Open strings from the lowest, as MIDI numbers with the capo. Empty for other instruments. */
  strings: number[];
}

export interface PlayerState {
  /** The music is drawn and can be played. */
  ready: boolean;
  drawn: boolean;
  playing: boolean;
  error: string | null;
  bars: number;
  tempo: number;
  tracks: TrackInfo[];
  shownTrack: number;
  speed: number;
  loop: { on: boolean; first: number; last: number };
  metronome: boolean;
  countIn: boolean;
  volume: number;
  source: 'synth' | 'video';
}

export interface Position {
  bar: number;
  tick: number;
  endTick: number;
  /** Seconds in the score at its written tempo. */
  time: number;
  endTime: number;
}

/** What a video must offer to lead the tablature. Times are seconds of the score. */
export interface ScoreClock {
  readonly duration: number;
  rate: number;
  volume: number;
  seek(scoreSeconds: number): void;
  play(): void;
  pause(): void;
}

/** Screen pixels between press and release. Below this, a press that slid to the next note is still a click. */
const DRAG_PIXELS = 40;

/** The clicks of alphaTab peak six times below the music at volume 1, and would hardly be heard. */
const CLICK_VOLUME = 5;

const PALETTE: Record<Shade, { ink: string; soft: string; line: string; number: string }> = {
  light: { ink: '#1d2321', soft: '#1d232190', line: '#a3aaa5', number: '#0f6b5c' },
  dark: { ink: '#eceee9', soft: '#eceee990', line: '#66706b', number: '#6fd3bb' },
};

const STAVES: Record<Staves, alphaTab.StaveProfile> = {
  both: alphaTab.StaveProfile.ScoreTab,
  tab: alphaTab.StaveProfile.Tab,
  notation: alphaTab.StaveProfile.Score,
};

export interface PlayerOptions {
  /** The element the music is drawn in. */
  surface: HTMLElement;
  /** The element that scrolls it. */
  viewport: HTMLElement;
  /** Folder of the site, with its final slash. */
  base: string;
  shade: Shade;
  staves: Staves;
  zoom: number;
  volume: number;
  metronome: boolean;
  countIn: boolean;
  /** Bars, from 0, were dragged over in the music, and repeat from now on. */
  onBarsDragged(first: number, last: number): void;
}

/** Shows and plays one tablature. The only module that talks to alphaTab in the page. */
export class ScorePlayer {
  readonly state: Watched<PlayerState>;
  readonly position = new Watched<Position>({ bar: 0, tick: 0, endTick: 0, time: 0, endTime: 0 });
  /** What is to be played on the track shown. */
  readonly notes = new Watched<ExpectedNote[]>([]);
  /** The words of the song, whichever track is shown. Null until the file is read. */
  readonly words = new Watched<SongWords | null>(null);
  private readonly api: alphaTab.AlphaTabApi;
  private readonly layer = document.createElement('div');
  /** Kinds of marks by the name of the note. */
  private readonly marks = new Map<number, string>();
  private written = new Map<number, alphaTab.model.Note>();
  private spans: BarSpan[] = [];
  private startTick = 0;
  private scrolled = false;
  private closed = false;
  /** How much faster than the tablature the recording of the video is played. */
  videoTempo = 1;
  private look: string;
  private pressedBeat: alphaTab.model.Beat | null = null;
  /** Where the mouse or finger went down and where it is now, on the screen. */
  private readonly pointer = { fromX: 0, fromY: 0, x: 0, y: 0 };
  private readonly listening = new AbortController();
  private readonly onBarsDragged: PlayerOptions['onBarsDragged'];

  constructor(options: PlayerOptions) {
    this.state = new Watched<PlayerState>({
      ready: false,
      drawn: false,
      playing: false,
      error: null,
      bars: 0,
      tempo: 0,
      tracks: [],
      shownTrack: 0,
      speed: 1,
      loop: { on: false, first: 0, last: 0 },
      metronome: options.metronome,
      countIn: options.countIn,
      volume: options.volume,
      source: 'synth',
    });

    this.look = [options.shade, options.staves, options.zoom].join();
    this.onBarsDragged = options.onBarsDragged;
    // alphaTab does not say how far a selection was dragged. These run before its own listeners.
    for (const type of ['pointerdown', 'pointermove', 'pointerup'] as const) {
      window.addEventListener(type, (event) => this.onPointer(event), { capture: true, signal: this.listening.signal });
    }
    const settings = new alphaTab.Settings();
    settings.core.fontDirectory = `${options.base}font/`;
    settings.core.includeNoteBounds = true;
    settings.core.logLevel = alphaTab.LogLevel.Warning;
    settings.importer.maxDecodingBufferSize = MAX_UNPACKED_BYTES;
    settings.display.staveProfile = STAVES[options.staves];
    settings.display.scale = options.zoom;
    settings.player.playerMode = alphaTab.PlayerMode.EnabledSynthesizer;
    settings.player.soundFont = `${options.base}soundfont/default.sf3`;
    settings.player.scrollElement = options.viewport;
    settings.player.scrollOffsetY = -24;
    settings.player.resetPlaybackRangeOnClick = false;
    paint(settings, options.shade);

    const api = new alphaTab.AlphaTabApi(options.surface, settings);
    this.api = api;
    this.layer.className = 'marks';
    this.layer.setAttribute('aria-hidden', 'true');
    options.surface.prepend(this.layer);
    // Timing stored in the file belongs to an audio track that is not used here.
    api.useSyncPoints = false;
    api.masterVolume = options.volume;
    api.metronomeVolume = options.metronome ? CLICK_VOLUME : 0;
    api.countInVolume = options.countIn ? CLICK_VOLUME : 0;

    api.scoreLoaded.on((score) => this.onScore(score));
    api.midiLoaded.on(() => this.onMidi());
    api.playerReady.on(() => this.change({ ready: true }));
    api.postRenderFinished.on(() => {
      this.change({ drawn: true });
      this.drawMarks();
      if (!this.scrolled && this.startTick > 0) api.scrollToCursor();
      this.scrolled = true;
    });
    api.playerStateChanged.on((event) => this.change({ playing: event.state === alphaTab.synth.PlayerState.Playing }));
    api.playerPositionChanged.on((event) => {
      this.position.set({
        bar: barAtTick(this.spans, event.currentTick),
        tick: event.currentTick,
        endTick: event.endTick,
        time: event.currentTime / 1000,
        endTime: event.endTime / 1000,
      });
    });
    api.beatMouseDown.on((beat) => (this.pressedBeat = beat));
    api.beatMouseUp.on(() => this.onRelease());
    api.soundFontLoadFailed.on(() =>
      this.change({ error: 'The instrument sounds could not be loaded, so there is no sound. Check the connection and reload the page.' }),
    );
    api.error.on((error) => {
      console.error(error);
      if (!this.state.get().drawn) this.change({ error: 'This file could not be shown. It may be damaged.' });
    });
  }

  private change(part: Partial<PlayerState>) {
    if (!this.closed) this.state.set({ ...this.state.get(), ...part });
  }

  private onScore(score: alphaTab.model.Score) {
    this.change({
      bars: score.masterBars.length,
      tempo: Math.round(score.tempo),
      loop: { on: false, first: 0, last: Math.min(3, score.masterBars.length - 1) },
      tracks: score.tracks.map((track, index) => ({
        index,
        name: track.name.trim() || `Track ${index + 1}`,
        details: describe(track),
        mute: false,
        solo: false,
        volume: 1,
        strings: openStrings(track),
      })),
    });
  }

  private onMidi() {
    this.spans = (this.api.tickCache?.masterBars ?? []).map((bar) => ({
      index: bar.masterBar.index,
      start: bar.start,
      end: bar.end,
    }));
    this.listNotes();
    const { score, tickCache } = this.api;
    if (score && tickCache) this.words.set(songWords(score, tickCache));
    if (this.startTick > 0) this.api.tickPosition = this.startTick;
    if (this.state.get().loop.on) this.applyLoop();
  }

  private onPointer({ type, clientX, clientY }: PointerEvent) {
    this.pointer.x = clientX;
    this.pointer.y = clientY;
    if (type === 'pointerdown') Object.assign(this.pointer, { fromX: clientX, fromY: clientY });
  }

  /**
   * alphaTab selects as soon as the pointer slides from one note to the next, which many clicks do.
   * Only a clear drag over more than one bar loops them. Anything less moves the cursor, like a click.
   */
  private onRelease() {
    const range = this.api.playbackRange;
    const kept = this.looped;
    if (!range || this.spans.length === 0 || (range.startTick === kept?.startTick && range.endTick === kept.endTick)) return;
    const { first, last } = barsOfRange(this.spans, range);
    const { fromX, fromY, x, y } = this.pointer;
    if (first !== last && Math.hypot(x - fromX, y - fromY) >= DRAG_PIXELS) {
      this.setLoop(true, first, last);
      this.onBarsDragged(first, last);
      return;
    }
    // Takes the selection of alphaTab away again, and keeps the loop there was, if any.
    this.applyLoop();
    const tick = this.pressedBeat && this.api.tickCache?.getBeatStart(this.pressedBeat);
    if (typeof tick === 'number' && tick >= 0 && (!kept || (tick >= kept.startTick && tick < kept.endTick))) this.seekTick(tick);
  }

  private listNotes() {
    const track = this.api.score?.tracks[this.state.get().shownTrack];
    const lookup = this.api.tickCache;
    if (!track || !lookup) return;
    this.written = new Map(
      track.staves.flatMap((staff) =>
        staff.bars.flatMap((bar) => bar.voices.flatMap((voice) => voice.beats.flatMap((beat) => beat.notes.map((note) => [note.id, note] as const)))),
      ),
    );
    this.clearMarks();
    this.notes.set(expectedNotes(track, lookup));
  }

  /** Colors notes. The kind becomes a class of the mark, see styles.css. */
  mark(ids: readonly number[], kind: string) {
    for (const id of ids) {
      this.marks.set(id, kind);
      this.drawMark(id, kind);
    }
  }

  /** Takes the color off these notes, or off all. */
  clearMarks(ids?: Iterable<number>) {
    if (ids) for (const id of ids) this.marks.delete(id);
    else this.marks.clear();
    this.drawMarks();
  }

  private drawMarks() {
    this.layer.textContent = '';
    for (const [id, kind] of this.marks) this.drawMark(id, kind);
  }

  private drawMark(id: number, kind: string) {
    this.layer.querySelectorAll(`[data-note="${id}"]`).forEach((old) => old.remove());
    const note = this.written.get(id);
    const beats = note && this.api.boundsLookup?.findBeats(note.beat);
    // One place on the staff and one on the tablature.
    for (const place of beats?.flatMap((beat) => beat.notes ?? []) ?? []) {
      if (place.note.id !== id) continue;
      const { x, y, w, h } = place.noteHeadBounds;
      const mark = document.createElement('div');
      mark.className = `mark ${kind}`;
      mark.dataset.note = String(id);
      Object.assign(mark.style, { left: `${x - 3}px`, top: `${y - 2}px`, width: `${w + 6}px`, height: `${h + 4}px` });
      this.layer.append(mark);
    }
  }

  load(bytes: Uint8Array, track: number, startTick: number) {
    this.startTick = startTick;
    this.change({ shownTrack: track });
    this.api.load(bytes, [track]);
  }

  showTrack(index: number) {
    const track = this.api.score?.tracks[index];
    if (!track) return;
    this.change({ shownTrack: index });
    this.listNotes();
    this.api.renderTracks([track]);
  }

  setMute(index: number, mute: boolean) {
    this.mix(index, { mute }, (track) => this.api.changeTrackMute([track], mute));
  }

  setSolo(index: number, solo: boolean) {
    this.mix(index, { solo }, (track) => this.api.changeTrackSolo([track], solo));
  }

  setTrackVolume(index: number, volume: number) {
    this.mix(index, { volume }, (track) => this.api.changeTrackVolume([track], volume));
  }

  private mix(index: number, part: Partial<TrackInfo>, apply: (track: alphaTab.model.Track) => void) {
    const track = this.api.score?.tracks[index];
    if (!track) return;
    apply(track);
    this.change({ tracks: this.state.get().tracks.map((info) => (info.index === index ? { ...info, ...part } : info)) });
  }

  playPause() {
    if (this.state.get().playing) this.api.pause();
    else this.api.play();
  }

  play() {
    if (!this.state.get().playing) this.api.play();
  }

  pause() {
    if (this.state.get().playing) this.api.pause();
  }

  seekTick(tick: number) {
    this.api.tickPosition = tick;
  }

  /** Goes to the start of the looped bars, or of the song. */
  rewind() {
    const { on, first } = this.state.get().loop;
    this.seekTick(on ? (this.startOf(first) ?? 0) : 0);
  }

  /** Moves by whole bars. */
  step(bars: number) {
    const { bar } = this.position.get();
    const target = Math.min(this.state.get().bars - 1, Math.max(0, bar + bars));
    const tick = this.startOf(target);
    if (tick !== null) this.seekTick(tick);
  }

  /** Everything that sounds in the whole song but the drums. */
  allNotes(): SoundingNote[] {
    const { score, tickCache } = this.api;
    return score && tickCache ? soundingNotes(score.tracks, tickCache) : [];
  }

  /** Seconds of the score that pass in one second of the clock on the wall. */
  get pace(): number {
    return this.state.get().speed * (this.state.get().source === 'video' ? this.videoTempo : 1);
  }

  /** Time in seconds of the score at a position in ticks. */
  timeAt(tick: number): number {
    return (this.api.tickCache?.tickToTime(tick, false) ?? 0) / 1000;
  }

  /** The bar, from 0, at a position in ticks. */
  barAt(tick: number): number {
    return barAtTick(this.spans, tick);
  }

  /** The looped part in ticks, or null when the loop is off. */
  get looped(): TickRange | null {
    const { on, first, last } = this.state.get().loop;
    return on ? rangeOfBars(this.spans, first, last) : null;
  }

  private startOf(bar: number): number | null {
    return this.spans.find((span) => span.index === bar)?.start ?? null;
  }

  setSpeed(speed: number) {
    this.api.playbackSpeed = speed;
    this.change({ speed });
  }

  setLoop(on: boolean, first: number, last: number) {
    const top = Math.max(0, this.state.get().bars - 1);
    const a = Math.min(top, Math.max(0, Math.min(first, last)));
    const b = Math.min(top, Math.max(0, Math.max(first, last)));
    this.change({ loop: { on, first: a, last: b } });
    this.applyLoop();
  }

  toggleLoop() {
    const { on, first, last } = this.state.get().loop;
    this.setLoop(!on, first, last);
  }

  private applyLoop() {
    const { on, first, last } = this.state.get().loop;
    const range = on ? rangeOfBars(this.spans, first, last) : null;
    this.api.isLooping = on;
    this.api.playbackRange = range;
    if (range && (this.api.tickPosition < range.startTick || this.api.tickPosition >= range.endTick)) {
      this.api.tickPosition = range.startTick;
    }
  }

  setMetronome(on: boolean) {
    this.api.metronomeVolume = on ? CLICK_VOLUME : 0;
    this.change({ metronome: on });
  }

  setCountIn(on: boolean) {
    this.api.countInVolume = on ? CLICK_VOLUME : 0;
    this.change({ countIn: on });
  }

  setVolume(volume: number) {
    this.api.masterVolume = volume;
    this.change({ volume });
  }

  setLook(shade: Shade, staves: Staves, zoom: number) {
    const look = [shade, staves, zoom].join();
    if (look === this.look) return;
    this.look = look;
    const { settings } = this.api;
    settings.display.staveProfile = STAVES[staves];
    settings.display.scale = zoom;
    paint(settings, shade);
    this.api.updateSettings();
    if (this.api.score) this.api.render();
  }

  /** Lets a video lead: its sound replaces the synthesizer, which is switched off. */
  followClock(clock: ScoreClock) {
    this.switchMode(alphaTab.PlayerMode.EnabledExternalMedia);
    this.change({ source: 'video' });
    // Both are played by the synthesizer, which is off now. A count-in would only be a silence.
    this.api.metronomeVolume = 0;
    this.api.countInVolume = 0;
    const output = this.api.player?.output as alphaTab.synth.IExternalMediaSynthOutput;
    output.handler = {
      get backingTrackDuration() {
        return clock.duration * 1000;
      },
      get playbackRate() {
        return clock.rate;
      },
      set playbackRate(value) {
        clock.rate = value;
      },
      get masterVolume() {
        return clock.volume;
      },
      set masterVolume(value) {
        clock.volume = value;
      },
      seekTo: (time) => clock.seek(time / 1000),
      play: () => clock.play(),
      pause: () => clock.pause(),
    };
  }

  /** The video reports its time, in seconds of the score. */
  clockTime(scoreSeconds: number) {
    if (this.state.get().source !== 'video') return;
    (this.api.player?.output as alphaTab.synth.IExternalMediaSynthOutput).updatePosition(scoreSeconds * 1000);
  }

  /** Goes back to the synthesizer. */
  followSynth() {
    if (this.state.get().source === 'synth') return;
    this.switchMode(alphaTab.PlayerMode.EnabledSynthesizer);
    this.change({ source: 'synth' });
    const { metronome, countIn } = this.state.get();
    this.setMetronome(metronome);
    this.setCountIn(countIn);
  }

  private switchMode(mode: alphaTab.PlayerMode) {
    this.api.pause();
    // Before the music is loaded, startTick still holds the saved position.
    if (this.spans.length > 0) this.startTick = this.api.tickPosition;
    this.api.settings.player.playerMode = mode;
    this.api.updateSettings();
    // The new player loads its sounds first. playerReady tells when it can play.
    this.change({ ready: this.api.isReadyForPlayback, playing: false });
  }

  close() {
    this.closed = true;
    this.listening.abort();
    this.api.destroy();
  }
}

function describe(track: alphaTab.model.Track): string {
  if (track.isPercussion) return 'Percussion';
  const staff = track.staves[0];
  if (!staff?.isStringed) return 'Notation';
  const strings = [...staff.tuning].reverse().map((note) => alphaTab.model.Tuning.getTextForTuning(note, false));
  return `${strings.join(' ')}${staff.capo > 0 ? `, capo ${staff.capo}` : ''}`;
}

function openStrings(track: alphaTab.model.Track): number[] {
  const staff = track.staves[0];
  if (track.isPercussion || !staff?.isStringed) return [];
  return staff.tuning.map((note) => note + staff.capo).sort((a, b) => a - b);
}

function paint(settings: alphaTab.Settings, shade: Shade) {
  const { ink, soft, line, number } = PALETTE[shade];
  const color = (text: string) => alphaTab.model.Color.fromJson(text)!;
  const { resources } = settings.display;
  resources.mainGlyphColor = color(ink);
  resources.secondaryGlyphColor = color(soft);
  resources.scoreInfoColor = color(ink);
  resources.staffLineColor = color(line);
  resources.barSeparatorColor = color(line);
  resources.barNumberColor = color(number);
}
