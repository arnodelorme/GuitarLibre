import { VideoClock } from './timing';

/** The part of the official YouTube IFrame API that is used here. */
interface YTPlayer {
  playVideo(): void;
  pauseVideo(): void;
  seekTo(seconds: number, allowSeekAhead: boolean): void;
  getCurrentTime(): number;
  getDuration(): number;
  getPlayerState(): number;
  getPlaybackRate(): number;
  setPlaybackRate(rate: number): void;
  getAvailablePlaybackRates(): number[];
  getVolume(): number;
  setVolume(volume: number): void;
  destroy(): void;
}
interface YTEvent {
  target: YTPlayer;
  data: number;
}
interface YTNamespace {
  Player: new (
    element: HTMLElement,
    options: {
      host: string;
      videoId: string;
      width: string;
      height: string;
      playerVars: Record<string, string | number>;
      events: Partial<Record<'onReady' | 'onStateChange' | 'onError' | 'onPlaybackRateChange', (event: YTEvent) => void>>;
    },
  ) => YTPlayer;
}
declare global {
  interface Window {
    YT?: YTNamespace;
    onYouTubeIframeAPIReady?: () => void;
  }
}

const ENDED = 0;
const PLAYING = 1;
const PAUSED = 2;
const LOAD_TIMEOUT_MS = 15_000;
const PLAYING_INTERVAL_MS = 50;
const IDLE_EVERY = 5;

const BLOCKED =
  'The YouTube player could not be loaded. You may be offline, or something in the browser or the network blocks YouTube.';

let api: Promise<YTNamespace> | null = null;

/** Loads the official script once, and only when a video is first used. */
function loadApi(): Promise<YTNamespace> {
  api ??= new Promise<YTNamespace>((resolve, reject) => {
    const script = document.createElement('script');
    const fail = () => {
      clearTimeout(timer);
      script.remove();
      api = null;
      reject(new Error(BLOCKED));
    };
    const timer = setTimeout(fail, LOAD_TIMEOUT_MS);
    window.onYouTubeIframeAPIReady = () => {
      clearTimeout(timer);
      if (window.YT) resolve(window.YT);
      else fail();
    };
    script.src = 'https://www.youtube.com/iframe_api';
    script.onerror = fail;
    document.head.append(script);
  });
  return api;
}

export function videoErrorMessage(code: number): string {
  switch (code) {
    case 2:
      return 'YouTube does not recognize this video address.';
    case 100:
      return 'This video is not available. It was removed or made private.';
    case 101:
    case 150:
      return 'The owner of this video does not allow it to be played on other websites.';
    case 153:
      return 'YouTube refused the video because the browser hides which website is asking for it.';
    default:
      return 'YouTube could not play this video.';
  }
}

export interface VideoEvents {
  onReady(rates: number[]): void;
  onPlay(): void;
  onPause(): void;
  onRate(rate: number): void;
  /** The current time of the video, in seconds, many times per second. */
  onTime(seconds: number): void;
  onError(message: string): void;
}

/** One embedded YouTube video that reports its time. */
export class YouTubeVideo {
  private player: YTPlayer | null = null;
  private ready = false;
  private closed = false;
  private failed = false;
  private readonly clock = new VideoClock();
  private pendingSeek: number | null = null;
  private timer: ReturnType<typeof setInterval> | undefined;
  private readyTimer: ReturnType<typeof setTimeout> | undefined;
  private lastIdle = -1;
  private readonly events: VideoEvents;

  constructor(host: HTMLElement, videoId: string, events: VideoEvents) {
    this.events = events;
    const slot = document.createElement('div');
    host.replaceChildren(slot);
    loadApi().then(
      (yt) => {
        if (!this.closed) this.open(yt, slot, videoId);
      },
      (error: Error) => this.fail(error.message),
    );
  }

  private open(yt: YTNamespace, slot: HTMLElement, videoId: string) {
    this.readyTimer = setTimeout(() => this.fail(BLOCKED), LOAD_TIMEOUT_MS);
    this.player = new yt.Player(slot, {
      host: 'https://www.youtube-nocookie.com',
      videoId,
      width: '100%',
      height: '100%',
      playerVars: { playsinline: 1, rel: 0, origin: window.location.origin },
      events: {
        onReady: (event) => {
          clearTimeout(this.readyTimer);
          if (this.closed || this.failed) return;
          this.player = event.target;
          this.ready = true;
          this.events.onReady(event.target.getAvailablePlaybackRates());
          let turn = 0;
          this.timer = setInterval(() => {
            turn += 1;
            if (this.isPlaying || turn % IDLE_EVERY === 0) this.tick();
          }, PLAYING_INTERVAL_MS);
        },
        onStateChange: (event) => {
          if (this.closed || this.failed) return;
          if (event.data === PLAYING) this.events.onPlay();
          else if (event.data === PAUSED || event.data === ENDED) this.events.onPause();
        },
        onPlaybackRateChange: (event) => {
          if (!this.closed) this.events.onRate(event.data);
        },
        onError: (event) => this.fail(videoErrorMessage(event.data)),
      },
    });
  }

  private fail(message: string) {
    if (this.closed || this.failed) return;
    this.failed = true;
    this.stopTimers();
    this.events.onError(message);
  }

  private stopTimers() {
    clearInterval(this.timer);
    clearTimeout(this.readyTimer);
  }

  private tick() {
    if (!this.player || this.pendingSeek !== null) return;
    const playing = this.isPlaying;
    const time = this.clock.read(this.player.getCurrentTime(), performance.now(), this.rate, playing);
    if (time === null || (!playing && time === this.lastIdle)) return;
    this.lastIdle = playing ? -1 : time;
    this.events.onTime(time);
  }

  private get isPlaying(): boolean {
    return this.ready && this.player?.getPlayerState() === PLAYING;
  }

  get time(): number {
    if (this.pendingSeek !== null) return this.pendingSeek;
    return this.ready ? (this.player?.getCurrentTime() ?? 0) : 0;
  }

  get duration(): number {
    return this.ready ? (this.player?.getDuration() ?? 0) : 0;
  }

  get rate(): number {
    return this.ready ? (this.player?.getPlaybackRate() ?? 1) : 1;
  }

  set rate(value: number) {
    if (this.ready) this.player?.setPlaybackRate(value);
  }

  get volume(): number {
    return this.ready ? (this.player?.getVolume() ?? 100) / 100 : 1;
  }

  set volume(value: number) {
    if (this.ready) this.player?.setVolume(Math.round(Math.min(1, value) * 100));
  }

  /** False until the first play. */
  get started(): boolean {
    const state = this.ready ? this.player?.getPlayerState() : undefined;
    return state === PLAYING || state === PAUSED;
  }

  /** Before the first play, YouTube starts a video that is sent somewhere, so the seek waits. */
  seek(seconds: number) {
    if (this.player && this.started) {
      this.clock.seek(seconds, performance.now());
      this.player.seekTo(seconds, true);
    } else {
      this.pendingSeek = seconds;
    }
  }

  play() {
    if (!this.ready || !this.player) return;
    if (this.pendingSeek !== null) {
      this.clock.seek(this.pendingSeek, performance.now());
      this.player.seekTo(this.pendingSeek, true);
      this.pendingSeek = null;
    }
    this.player.playVideo();
  }

  pause() {
    if (this.ready) this.player?.pauseVideo();
  }

  close() {
    this.closed = true;
    this.stopTimers();
    this.player?.destroy();
    this.player = null;
  }
}
