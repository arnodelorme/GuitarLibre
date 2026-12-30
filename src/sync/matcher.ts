import { SoundError, SoundTap, type SoundSource } from '../audio/soundTap';
import type { ChromaReport } from '../audio/chroma.worker';
import type { ScorePlayer } from '../notation/scorePlayer';
import { Timeline } from '../practice/timeline';
import { Watched } from '../watched';
import type { HeardFrame } from './align';
import type { JudgeOrder } from './judge.worker';
import { normalizeOffset, normalizeTempo } from './timing';
import { LONGEST, LOOK_EVERY, type Verdict } from './verdict';
import type { Timing, VideoSession } from './videoSession';

export interface MatcherState {
  phase: 'idle' | 'asking' | 'loading' | 'listening';
  /** The video that is listened to, or that the result is about. */
  videoId: string;
  source: SoundSource;
  /** Seconds of the video heard so far. */
  heard: number;
  error: string | null;
  result: Exclude<Verdict, { kind: 'listening' }> | null;
}

export interface MatcherOptions {
  device: string;
  /** Seconds between the sound of the page and its return through the microphone. */
  delay: number;
}

/** The reports of the video that surround a sound must have come before the sound is placed, in seconds. */
const SETTLE = 0.4;
/** Seconds a shared tab takes to hand its sound over, measured in Chromium 156. See docs/video-search.md. */
const TAB_DELAY = 0.026;
/** After a mismatch the sound stays open for this long, so that the next video needs no new permission. */
const KEEP_OPEN_MS = 60_000;

/** Listens to a video while it plays from its start, and finds where bar 1 is. */
export class VideoMatcher {
  readonly state = new Watched<MatcherState>({ phase: 'idle', videoId: '', source: 'tab', heard: 0, error: null, result: null });
  private readonly player: ScorePlayer;
  private readonly onMatch: (videoId: string, timing: Timing) => void;
  private options: MatcherOptions;
  private tap: SoundTap | null = null;
  private judge: Worker | null = null;
  private session: VideoSession | null = null;
  private unwatch: (() => void) | null = null;
  private readonly timeline = new Timeline();
  private stretch = -1;
  private waiting: ({ at: number } & Omit<HeardFrame, 'time'> & { level: number })[] = [];
  private nextLook = LOOK_EVERY;
  private looking = false;
  private over = false;
  /** Counts the attempts, so that a permission given too late is dropped. */
  private attempt = 0;
  /** The next video is to be listened to as soon as it is there. */
  private armed = false;
  private closing: ReturnType<typeof setTimeout> | undefined;

  constructor(player: ScorePlayer, options: MatcherOptions, onMatch: (videoId: string, timing: Timing) => void) {
    this.player = player;
    this.options = options;
    this.onMatch = onMatch;
  }

  configure(options: MatcherOptions) {
    this.options = options;
  }

  private change(part: Partial<MatcherState>) {
    this.state.set({ ...this.state.get(), ...part });
  }

  /** Asks for the sound, unless it is still open, then listens. Call it from a click. */
  async start(session: VideoSession, source: SoundSource) {
    this.cancel();
    const attempt = this.attempt;
    clearTimeout(this.closing);
    if (this.tap?.source !== source) {
      this.closeTap();
      // Known before the permission, so that a video that leaves the page meanwhile is given up.
      this.session = session;
      this.change({ phase: 'asking', videoId: session.videoId, source, error: null, result: null, heard: 0 });
      try {
        const tap = await SoundTap.open(source, this.options.device, {
          onReport: (report) => {
            if (tap === this.tap) this.receive(report);
          },
          onLost: () => {
            if (tap !== this.tap) return;
            const busy = this.state.get().phase !== 'idle';
            this.cancel();
            this.closeTap();
            if (busy) this.change({ error: 'The sharing of the sound was stopped before the end.' });
          },
        });
        if (attempt !== this.attempt) return tap.close();
        this.tap = tap;
      } catch (error) {
        if (attempt !== this.attempt) return;
        this.stop(null);
        this.change({ error: error instanceof SoundError ? error.message : 'The video could not be heard.' });
        return;
      }
    }
    this.listen(session);
  }

  /** The next video that comes is listened to by itself, if the sound is still open. */
  expectNext() {
    this.armed = this.tap !== null;
    clearTimeout(this.closing);
  }

  /** A video was put in the page. */
  attach(session: VideoSession) {
    if (!this.armed) return;
    this.armed = false;
    this.listen(session);
  }

  /** A video left the page. */
  detach(session: VideoSession) {
    if (this.session === session) this.cancel();
  }

  private listen(session: VideoSession) {
    this.session = session;
    this.change({ phase: 'loading', videoId: session.videoId, error: null, result: null, heard: 0 });
    const follow = () => {
      const { status } = session.state.get();
      if (status === 'loading') return;
      if (status === 'error') {
        // The page already says why. The sound stays open for another video.
        this.stop(null);
        this.keepOpen();
        return;
      }
      if (this.judge) return;
      this.timeline.clear();
      this.stretch = -1;
      this.waiting = [];
      this.nextLook = LOOK_EVERY;
      this.looking = this.over = false;
      this.judge = new Worker(new URL('./judge.worker.ts', import.meta.url), { type: 'module' });
      this.judge.onmessage = ({ data }: MessageEvent<Verdict>) => this.decide(data);
      this.order({ notes: this.player.allNotes() });
      this.change({ phase: 'listening' });
      session.startListening({
        onTime: (seconds) => this.timeline.report(performance.now() / 1000, seconds, 1),
        onStop: (ended) => {
          if (ended) this.finish();
          else if (this.state.get().heard > 0) {
            this.cancel();
            this.change({ error: 'The video was paused, so the listening stopped.' });
          }
        },
      });
    };
    this.unwatch = session.state.subscribe(follow);
    follow();
  }

  private order(order: JudgeOrder) {
    this.judge?.postMessage(order);
  }

  private receive({ frames, lead }: ChromaReport) {
    if (this.state.get().phase !== 'listening' || this.over || !this.tap) return;
    const delay = this.tap.source === 'microphone' ? this.options.delay : TAB_DELAY;
    const toPage = lead - performance.timeOrigin / 1000 - delay;
    for (const { time, parts, level } of frames) this.waiting.push({ at: time + toPage, parts, level });

    const settled = performance.now() / 1000 - SETTLE;
    const placed: (HeardFrame & { level: number })[] = [];
    while (this.waiting.length > 0 && this.waiting[0].at < settled) {
      const { at, parts, level } = this.waiting.shift()!;
      const place = this.timeline.find(at);
      // An advertisement, or the time before the video starts, has no place.
      if (!place || place.score < place.start) continue;
      if (place.stretch !== this.stretch) {
        this.stretch = place.stretch;
        this.nextLook = LOOK_EVERY;
        placed.length = 0;
        this.order({ restart: true });
      }
      placed.push({ time: place.score, parts, level });
    }
    const last = placed.at(-1)?.time;
    if (last === undefined) return;
    this.order({ frames: placed });
    if (Math.floor(last) !== this.state.get().heard) this.change({ heard: Math.floor(last) });
    if (last >= LONGEST) this.finish();
    else if (last >= this.nextLook && !this.looking) {
      this.nextLook = last + LOOK_EVERY;
      this.looking = true;
      this.order({ over: false });
    }
  }

  /** Nothing more will be heard: asks for the last word. */
  private finish() {
    if (this.over) return;
    this.over = true;
    this.order({ over: true });
  }

  private decide(verdict: Verdict) {
    this.looking = false;
    if (verdict.kind === 'listening') return;
    const { videoId } = this.state.get();
    if (verdict.kind === 'match') {
      const timing = { offset: normalizeOffset(verdict.offset), tempo: normalizeTempo(verdict.tempo) };
      this.stop(timing);
      this.closeTap();
      this.onMatch(videoId, timing);
    } else {
      this.stop(null);
      this.keepOpen();
    }
    this.change({ result: verdict });
  }

  private stop(found: Timing | null) {
    this.unwatch?.();
    this.unwatch = null;
    this.judge?.terminate();
    this.judge = null;
    this.waiting = [];
    this.session?.stopListening(found);
    this.session = null;
    this.change({ phase: 'idle' });
  }

  private keepOpen() {
    clearTimeout(this.closing);
    this.closing = setTimeout(() => this.closeTap(), KEEP_OPEN_MS);
  }

  private closeTap() {
    clearTimeout(this.closing);
    this.armed = false;
    const { tap } = this;
    this.tap = null;
    tap?.close();
  }

  /** Gives up. The video stays, with the timing it had. */
  cancel() {
    this.attempt++;
    if (this.state.get().phase === 'idle') return;
    this.stop(null);
    this.keepOpen();
  }

  close() {
    this.cancel();
    this.closeTap();
  }
}
