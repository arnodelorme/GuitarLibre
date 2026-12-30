import { SoundError, SoundTap, type SoundSource } from '../audio/soundTap';
import type { ChromaReport } from '../audio/chroma.worker';
import type { ScorePlayer } from '../notation/scorePlayer';
import { Timeline } from '../practice/timeline';
import { Watched } from '../watched';
import type { HeardFrame } from './align';
import { FOLLOW_EVERY, type Look } from './follow';
import type { JudgeAnswer, JudgeOrder } from './judge.worker';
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
  /** The video is lined up, and the page goes on listening while it plays, to correct the time. */
  following: boolean;
  /** Seconds of the score from which the notes no longer fit, or null while they do. */
  lostFrom: number | null;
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
/** A video that stays paused is no longer listened to after this time. */
const PAUSED_MS = 5 * 60_000;
/** Seconds without a report of the position after which the video is taken to have stood still. */
const STILL = 0.7;
/** Looks in a row without a sure place before the visitor is told. */
const LOST_AFTER = 8;

/** Listens to a video while it plays from its start, and finds where bar 1 is. Then follows it. */
export class VideoMatcher {
  readonly state = new Watched<MatcherState>({ phase: 'idle', videoId: '', source: 'tab', heard: 0, error: null, result: null, following: false, lostFrom: null });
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
  /** Looks in a row that were not sure, while the video is followed. */
  private doubts = 0;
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
    this.stopFollowing(true);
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
            this.stopFollowing();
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
    clearTimeout(this.closing);
    this.listen(session);
  }

  /** A video left the page. */
  detach(session: VideoSession) {
    if (this.session !== session) return;
    this.stopFollowing(this.armed);
    this.cancel();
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
      this.open({ notes: this.player.allNotes() });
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

  private open(order: JudgeOrder) {
    this.judge?.terminate();
    this.timeline.clear();
    this.stretch = -1;
    this.waiting = [];
    this.nextLook = LOOK_EVERY;
    this.looking = this.over = false;
    this.judge = new Worker(new URL('./judge.worker.ts', import.meta.url), { type: 'module' });
    this.judge.onmessage = ({ data }: MessageEvent<JudgeAnswer>) => (data.kind === 'followed' ? this.correct(data.look) : this.decide(data));
    this.order(order);
  }

  /** Goes on listening while the video plays, and corrects the time on the way. */
  private follow(session: VideoSession, timing: Timing) {
    this.session = session;
    this.doubts = 0;
    this.open({ notes: this.player.allNotes(), follow: timing });
    this.change({ following: true, lostFrom: null });
    let last = 0;
    session.observer = {
      onTime: (seconds, rate) => {
        clearTimeout(this.closing);
        const now = performance.now() / 1000;
        // After a pause or a wait for the network, the older reports say nothing about now.
        if (now - last > STILL) this.timeline.clear();
        last = now;
        this.timeline.report(now, seconds, rate);
      },
      onPause: (ended) => {
        this.timeline.clear();
        if (ended) return this.stopFollowing();
        clearTimeout(this.closing);
        this.closing = setTimeout(() => this.stopFollowing(), PAUSED_MS);
      },
    };
    this.closing = setTimeout(() => this.stopFollowing(), PAUSED_MS);
  }

  private correct(look: Look | null) {
    this.looking = false;
    const { following, videoId, lostFrom } = this.state.get();
    if (!following || !look) return;
    this.doubts = look.sure ? 0 : this.doubts + 1;
    if (look.sure) {
      if (lostFrom !== null) this.change({ lostFrom: null });
      this.onMatch(videoId, look.timing);
    } else if (this.doubts === LOST_AFTER) this.change({ lostFrom: Math.max(0, look.score - (LOST_AFTER - 1) * FOLLOW_EVERY) });
  }

  /** Ends the corrections. The times found so far stay. */
  stopFollowing(keepSound = false) {
    if (!this.state.get().following) return;
    clearTimeout(this.closing);
    if (this.session) this.session.observer = null;
    this.session = null;
    this.judge?.terminate();
    this.judge = null;
    this.waiting = [];
    this.change({ following: false });
    if (keepSound) this.keepOpen();
    else this.closeTap();
  }

  private order(order: JudgeOrder) {
    this.judge?.postMessage(order);
  }

  private receive({ frames, lead }: ChromaReport) {
    const { phase, following } = this.state.get();
    if ((phase !== 'listening' && !following) || this.over || !this.tap) return;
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
        this.nextLook = (following ? place.score : 0) + LOOK_EVERY;
        placed.length = 0;
        this.order({ restart: true });
      }
      placed.push({ time: place.score, parts, level });
    }
    const last = placed.at(-1)?.time;
    if (last === undefined) return;
    this.order({ frames: placed });
    if (following) {
      if (last < this.nextLook || this.looking) return;
      this.nextLook = last + FOLLOW_EVERY;
      this.looking = true;
      return this.order({ over: false });
    }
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
      const timing = { offset: normalizeOffset(verdict.offset), tempo: normalizeTempo(verdict.tempo), points: verdict.points };
      const { session } = this;
      this.stop(timing);
      this.onMatch(videoId, timing);
      // The microphone also hears the guitar of the visitor, so only the sound of the tab is followed.
      if (session && this.tap?.source === 'tab') this.follow(session, timing);
      else this.closeTap();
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
    this.stopFollowing();
    this.cancel();
    this.closeTap();
  }
}
