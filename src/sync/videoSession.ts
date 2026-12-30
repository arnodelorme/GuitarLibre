import type { ScorePlayer } from '../notation/scorePlayer';
import { Watched } from '../watched';
import { nearestRate, scoreToVideo, type TimePoint, videoToScore } from './timing';
import { YouTubeVideo } from './youtube';

export interface VideoState {
  status: 'loading' | 'ready' | 'error';
  message: string;
  rates: number[];
}

/** Where bar 1 is in the video, how fast the recording is, and the places heard on the way. See timing.ts. */
export interface Timing {
  offset: number;
  tempo: number;
  points: readonly TimePoint[];
}

/** Told while the video is only listened to. */
export interface Audience {
  onTime(videoSeconds: number): void;
  /** The video was paused, or came to its end. */
  onStop(ended: boolean): void;
}

/** Told while the video plays and leads the tablature. */
export interface Observer {
  onTime(videoSeconds: number, rate: number): void;
  onPause(ended: boolean): void;
}

/** Joins one video and the tablature: the video leads, the tablature follows. */
export class VideoSession {
  readonly state = new Watched<VideoState>({ status: 'loading', message: '', rates: [1] });
  readonly videoId: string;
  private readonly video: YouTubeVideo;
  private readonly player: ScorePlayer;
  private timing: Timing;
  /** While somebody listens to the video, the tablature stands still. */
  private audience: Audience | null = null;
  private speed = 1;
  /** Listens along while the video leads. */
  observer: Observer | null = null;

  constructor(host: HTMLElement, player: ScorePlayer, videoId: string, timing: Timing) {
    this.player = player;
    this.videoId = videoId;
    this.timing = timing;
    player.videoTempo = timing.tempo;
    this.video = new YouTubeVideo(host, videoId, {
      onReady: (rates) => {
        this.lead(rates);
        this.state.set({ status: 'ready', message: '', rates });
      },
      onPlay: () => player.play(),
      onPause: () => {
        player.pause();
        const ended = this.video.duration > 0 && this.video.time > this.video.duration - 1;
        if (this.audience) this.audience.onStop(ended);
        else this.observer?.onPause(ended);
      },
      onRate: (rate) => {
        if (rate !== player.state.get().speed) player.setSpeed(rate);
      },
      onTime: (seconds) => {
        if (this.audience) return this.audience.onTime(seconds);
        player.clockTime(this.toScore(seconds));
        if (this.video.playing) this.observer?.onTime(seconds, this.video.rate);
      },
      onError: (message) => {
        this.state.set({ status: 'error', message, rates: [1] });
        player.followSynth();
      },
    });
  }

  private toScore(videoSeconds: number): number {
    return videoToScore(videoSeconds, this.timing.offset, this.timing.tempo, this.timing.points);
  }

  private toVideo(scoreSeconds: number): number {
    return scoreToVideo(scoreSeconds, this.timing.offset, this.timing.tempo, this.timing.points);
  }

  private lead(rates: number[]) {
    const { video } = this;
    const toScore = () => this.toScore(video.duration);
    this.player.followClock({
      get duration() {
        return toScore();
      },
      get rate() {
        return video.rate;
      },
      set rate(value) {
        video.rate = value;
      },
      get volume() {
        return video.volume;
      },
      set volume(value) {
        video.volume = value;
      },
      seek: (seconds) => {
        if (!this.audience) video.seek(this.toVideo(seconds));
      },
      play: () => video.play(),
      pause: () => video.pause(),
    });
    this.player.setSpeed(nearestRate(this.player.state.get().speed, rates));
    this.cue();
  }

  /** The first play of the video starts where the tablature is. */
  private cue() {
    this.video.seek(this.toVideo(this.player.position.get().time));
  }

  /** Once the video was started it stays where it is, and the tablature moves. */
  setTiming({ offset, tempo, points }: Timing) {
    if (offset === this.timing.offset && tempo === this.timing.tempo && points === this.timing.points) return;
    this.timing = { offset, tempo, points };
    this.player.videoTempo = tempo;
    if (this.state.get().status !== 'ready' || this.audience) return;
    if (!this.video.started) this.cue();
    else this.player.clockTime(this.toScore(this.video.time));
  }

  /** Plays the video from its start at its own speed, to be listened to. */
  startListening(audience: Audience) {
    this.speed = this.player.state.get().speed;
    this.player.setSpeed(1);
    this.audience = audience;
    this.video.seek(0);
    this.video.play();
  }

  /** Stops the video and goes to bar 1, with the new timing if one was found. */
  stopListening(found: Timing | null) {
    if (!this.audience) return;
    this.audience = null;
    if (found) this.setTiming(found);
    if (this.state.get().status !== 'ready') return;
    this.video.pause();
    this.player.pause();
    this.player.setSpeed(this.speed);
    this.player.rewind();
    this.cue();
  }

  get videoTime(): number {
    return this.video.time;
  }

  close() {
    this.audience = null;
    this.observer = null;
    this.video.close();
    this.player.videoTempo = 1;
    this.player.followSynth();
  }
}
