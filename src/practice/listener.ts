import { CLICKS, findDelay, LONGEST_DELAY, playClicks } from '../audio/delay';
import type { HeardNote } from '../audio/detector';
import type { Meter, Report } from '../audio/detector.worker';
import { Microphone, MicrophoneError } from '../audio/microphone';
import { hertzOf, median } from '../audio/pitch';
import type { ExpectedNote } from '../notation/expected';
import type { ScorePlayer } from '../notation/scorePlayer';
import { Watched } from '../watched';
import { comparePitch, Judge, type Rules, type Run, type Tally, type Verdict } from './judge';
import { startOfPass, Timeline, type Place } from './timeline';

export interface ListenerState {
  status: 'off' | 'starting' | 'on';
  error: string | null;
  /** The input in use. */
  device: string;
  /** False when the browser cleans the sound although it was asked not to. */
  raw: boolean;
  /** The delay is being measured. */
  measuring: boolean;
  /** The note that is waited for, or null when the music plays by itself. */
  waiting: { low: number; high: number } | null;
  /** Counts of the pass that plays, or of the last one. */
  tally: Tally | null;
  /** Median lateness of the recognized notes of the last pass, in seconds. Null under five notes. */
  lateness: number | null;
  message: string | null;
}

export interface ListenerOptions {
  device: string;
  /** Seconds between the music in the player and the guitar in the input. */
  delay: number;
  timing: number;
  pitch: number;
}

const SILENT: Meter = { level: -100, midi: null };
/** Notes judged before a pass is worth keeping. */
const WORTH_KEEPING = 4;

interface Pass {
  stretch: number;
  judge: Judge;
  /** Ends of the pass in seconds of the score. */
  from: number;
  to: number;
  last: number;
  speed: number;
}

/** Listens to the guitar while a tablature plays, or waits for each note. */
export class Listener {
  readonly state = new Watched<ListenerState>({
    status: 'off',
    error: null,
    device: '',
    raw: true,
    measuring: false,
    waiting: null,
    tally: null,
    lateness: null,
    message: null,
  });
  readonly meter = new Watched<Meter>(SILENT);
  private readonly player: ScorePlayer;
  private readonly onRun: (run: Run) => void;
  private readonly onDelay: (seconds: number) => void;
  private readonly unwatch: (() => void)[];
  private readonly timeline = new Timeline();
  private readonly rules: Rules;
  private options: ListenerOptions;
  private microphone: Microphone | null = null;
  /** From the clock of the samples to the clock of the page, in seconds. */
  private lead = 0;
  private settled = 0;
  /** Counts the attempts to open an input, so a slow one that is no longer wanted is dropped. */
  private attempt = 0;
  private closed = false;
  private heard: HeardNote[] = [];
  /** Sounds that matched nothing at the end of a loop. They may be early notes of the next turn. */
  private early: HeardNote[] = [];
  /** Page time from which the guitar is heard. */
  private since = 0;
  private pass: Pass | null = null;
  private playing = false;
  /** Page time at which the music stopped, until the last notes are judged. */
  private stoppedAt: number | null = null;
  private target: ExpectedNote | null = null;
  private movedAt = 0;
  private clicks: number[] | null = null;

  constructor(player: ScorePlayer, options: ListenerOptions, onRun: (run: Run) => void, onDelay: (seconds: number) => void) {
    this.player = player;
    this.options = options;
    this.rules = { timing: options.timing, pitch: options.pitch, speed: player.pace };
    this.onRun = onRun;
    this.onDelay = onDelay;
    this.unwatch = [
      player.state.subscribe(() => this.followPlayer()),
      player.position.subscribe(() => this.followPosition()),
      player.notes.subscribe(() => this.changeNotes()),
    ];
  }

  configure(options: ListenerOptions) {
    const moved = options.device !== this.options.device;
    this.options = options;
    this.rules.timing = options.timing;
    this.rules.pitch = options.pitch;
    if (moved && this.state.get().status !== 'off') void this.start();
  }

  private change(part: Partial<ListenerState>) {
    if (!this.closed) this.state.set({ ...this.state.get(), ...part });
  }

  async start() {
    this.release();
    const attempt = ++this.attempt;
    this.change({ status: 'starting', error: null, message: null });
    try {
      const microphone = await Microphone.open(this.options.device, this.lowest, {
        onReport: (report) => {
          if (attempt === this.attempt) this.receive(report);
        },
        onLost: () => {
          this.stop();
          this.change({ error: 'The microphone was disconnected. Connect it again, then press Start listening.' });
        },
      });
      if (attempt !== this.attempt || this.closed) return microphone.close();
      this.microphone = microphone;
      this.since = performance.now() / 1000;
      this.change({ status: 'on', device: microphone.deviceId, raw: microphone.raw });
    } catch (error) {
      if (attempt !== this.attempt) return;
      this.change({ status: 'off', error: error instanceof MicrophoneError ? error.message : 'The microphone could not be started.' });
    }
  }

  stop() {
    this.attempt++;
    this.finishPass();
    this.release();
    this.change({ status: 'off', waiting: null, measuring: false });
  }

  private release() {
    this.microphone?.close();
    this.microphone = null;
    this.clicks = null;
    this.heard = [];
    this.early = [];
    this.pass = null;
    this.target = null;
    this.meter.set(SILENT);
  }

  close() {
    this.stop();
    this.closed = true;
    for (const stop of this.unwatch) stop();
  }

  /** The lowest pitch to expect, two semitones lower for a string that is out of tune. */
  private get lowest(): number {
    const { tracks, shownTrack } = this.player.state.get();
    const pitches = [...(tracks[shownTrack]?.strings ?? []), ...this.player.notes.get().map((note) => note.low)];
    return hertzOf((pitches.length > 0 ? pitches.reduce((a, b) => Math.min(a, b)) : 40) - 2);
  }

  private changeNotes() {
    this.pass = null;
    this.heard = [];
    this.early = [];
    this.timeline.clear();
    this.microphone?.tune(this.lowest);
    if (this.target) this.waitFrom(this.player.position.get().tick);
    this.change({ tally: null, lateness: null });
  }

  private receive({ notes, settled, lead, meter }: Report) {
    this.lead = lead - performance.timeOrigin / 1000;
    this.settled = settled;
    this.meter.set(meter);
    for (const note of notes) this.hear(note);
    this.advance();
  }

  private hear(note: HeardNote) {
    if (this.clicks) this.clicks.push(note.time);
    else if (this.target) this.answer(note);
    else if (this.playing || this.stoppedAt !== null) this.heard.push(note);
  }

  /** The moment, on the clock of the page, at which the player meant a sound of the input. */
  private meant(sampleTime: number): number {
    return sampleTime + this.lead - this.options.delay;
  }

  private followPlayer() {
    const { playing } = this.player.state.get();
    this.rules.speed = this.player.pace;
    if (playing === this.playing) return;
    this.playing = playing;
    if (playing) {
      if (this.target) this.stopWaiting();
      this.finishPass();
      this.timeline.clear();
      this.heard = [];
      this.stoppedAt = null;
    } else {
      this.stoppedAt = performance.now() / 1000;
    }
  }

  private followPosition() {
    const { time, tick } = this.player.position.get();
    if (this.playing) this.timeline.report(performance.now() / 1000, time, this.rules.speed);
    // The player was sent elsewhere while a note is waited for.
    else if (this.target && performance.now() - this.movedAt > 500 && Math.abs(tick - this.target.tick) > 10) this.waitFrom(tick);
  }

  /** Judges all that is old enough to be known for sure. */
  private advance() {
    if (!this.microphone || this.target || (!this.playing && this.stoppedAt === null)) return;
    if (this.playing && this.timeline.young(performance.now() / 1000)) return;
    const settled = this.meant(this.settled);
    while (this.heard.length > 0 && this.meant(this.heard[0].time) <= settled) {
      const note = this.heard.shift()!;
      const { time, midi, soft } = note;
      const place = this.timeline.find(this.meant(time));
      if (!place) continue;
      this.enter(place);
      if (!this.pass?.judge.hear({ time: place.score, midi, soft })) this.early = [...this.early.slice(-3), note];
      this.showTally();
    }
    const end = this.stoppedAt === null ? settled : Math.min(settled, this.stoppedAt);
    const place = this.timeline.find(end);
    if (place) {
      this.enter(place);
      if (this.pass) {
        this.pass.last = Math.min(place.score, this.pass.to);
        this.pass.judge.settle(place.score);
        this.showTally();
      }
    }
    if (this.stoppedAt !== null && settled > this.stoppedAt + 0.3) {
      this.finishPass();
      this.stoppedAt = null;
    }
  }

  /** Starts a new pass when the music went back or elsewhere. */
  private enter({ stretch, start }: Place) {
    if (this.pass && stretch <= this.pass.stretch) return;
    this.finishPass();
    const loop = this.player.looped;
    // Nothing is asked for the time before the microphone was on.
    const began = startOfPass(start, loop && this.player.timeAt(loop.startTick), this.rules.speed);
    const from = Math.max(began, this.timeline.findIn(stretch, this.since) ?? began) - 0.01;
    const to = loop ? this.player.timeAt(loop.endTick) : Infinity;
    const notes = this.player.notes.get().filter((note) => note.time >= from && note.time < to - 0.001);
    this.player.clearMarks(notes.flatMap((note) => note.ids));
    const judge = new Judge(notes, this.rules, (note, verdict) => this.color(note, verdict));
    this.pass = { stretch, judge, from, to, last: from, speed: this.player.state.get().speed };
    for (const { time, midi, soft } of this.early) {
      const before = this.timeline.findIn(stretch, this.meant(time));
      if (before !== null && before > from - 0.3) judge.hear({ time: before, midi, soft });
    }
    this.early = [];
  }

  private color(note: ExpectedNote, verdict: Verdict) {
    this.player.mark(note.ids, verdict);
  }

  private showTally() {
    const tally = this.pass?.judge.tally;
    if (tally && JSON.stringify(tally) !== JSON.stringify(this.state.get().tally)) this.change({ tally });
  }

  private finishPass() {
    const { pass } = this;
    if (!pass) return;
    this.pass = null;
    const { judge, from, to, last, speed } = pass;
    const end = Math.min(to, this.player.position.get().endTime);
    // At the end of the loop or of the song, the last notes have had their time.
    if (last > end - 0.35) judge.settle(Infinity);
    const { tally, lateness } = judge;
    this.change({ tally, lateness: lateness.length >= 5 ? median(lateness) : null });
    const judged = tally.right + tally.offTime + tally.wrong + tally.missed;
    if (!judge.played || judged < WORTH_KEEPING) return;
    const notes = this.player.notes.get().filter((note) => note.time >= from && note.time <= last);
    if (notes.length === 0) return;
    this.onRun({
      ...tally,
      at: Date.now(),
      track: this.player.state.get().shownTrack,
      speed,
      firstBar: this.player.barAt(notes[0].tick),
      lastBar: this.player.barAt(notes[notes.length - 1].tick),
    });
  }

  /** Stops the music and goes on only when the right note is heard. */
  startWaiting() {
    if (!this.microphone) return;
    this.player.pause();
    this.finishPass();
    this.stoppedAt = null;
    this.timeline.clear();
    this.heard = [];
    this.change({ message: null, tally: null });
    this.waitFrom(this.player.position.get().tick);
  }

  stopWaiting() {
    this.target = null;
    this.change({ waiting: null });
  }

  /** Waits for the first single note from here on. */
  private waitFrom(tick: number) {
    const loop = this.player.looped;
    const singles = this.player.notes.get().filter((note) => note.single && (!loop || (note.tick >= loop.startTick && note.tick < loop.endTick)));
    const next = singles.find((note) => note.tick >= tick - 1) ?? (loop ? singles[0] : undefined);
    if (!next) {
      this.stopWaiting();
      this.change({ message: singles.length > 0 ? 'That was the last note.' : 'There is no single note to wait for on this track.' });
      return;
    }
    // Colors are taken off when a loop starts again.
    if (!this.target || next.tick <= this.target.tick) {
      this.player.clearMarks(singles.filter((note) => note.tick >= next.tick).flatMap((note) => note.ids));
    }
    this.target = next;
    this.movedAt = performance.now();
    this.player.seekTick(next.tick);
    this.change({ waiting: { low: next.low, high: next.high } });
  }

  private answer(note: HeardNote) {
    const target = this.target!;
    const verdict = comparePitch(target, note, this.rules.pitch);
    // The end of a slide or of a bend says nothing about the next note.
    if (verdict !== 'right' && note.soft) return;
    this.color(target, verdict);
    if (verdict === 'right') this.waitFrom(target.tick + 2);
  }

  /** Plays clicks and listens to them, to learn how late sounds arrive. */
  async measureDelay() {
    const { microphone } = this;
    if (!microphone || this.clicks) return;
    this.player.pause();
    this.stopWaiting();
    this.clicks = [];
    this.change({ measuring: true, message: null });
    const start = playClicks(microphone.context);
    const length = start - microphone.context.currentTime + CLICKS[CLICKS.length - 1] + LONGEST_DELAY + 0.3;
    await new Promise((resolve) => setTimeout(resolve, length * 1000));
    if (this.microphone !== microphone) return;
    const delay = findDelay(start, this.clicks ?? []);
    this.clicks = null;
    this.change({
      measuring: false,
      message:
        delay === null
          ? 'The clicks were not heard. Turn the sound up, and use the speakers or hold one side of the headphones next to the microphone.'
          : `Measured: ${Math.round(delay * 1000)} ms.`,
    });
    if (delay !== null) this.onDelay(delay);
  }
}
