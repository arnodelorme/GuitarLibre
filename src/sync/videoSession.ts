import type { ScorePlayer } from '../notation/scorePlayer';
import { Watched } from '../watched';
import { nearestRate, scoreToVideo, videoToScore } from './timing';
import { YouTubeVideo } from './youtube';

export interface VideoState {
  status: 'loading' | 'ready' | 'error';
  message: string;
  rates: number[];
}

/** Joins one video and the tablature: the video leads, the tablature follows. */
export class VideoSession {
  readonly state = new Watched<VideoState>({ status: 'loading', message: '', rates: [1] });
  private readonly video: YouTubeVideo;
  private readonly player: ScorePlayer;
  private offset: number;

  constructor(host: HTMLElement, player: ScorePlayer, videoId: string, offset: number) {
    this.player = player;
    this.offset = offset;
    this.video = new YouTubeVideo(host, videoId, {
      onReady: (rates) => {
        this.state.set({ status: 'ready', message: '', rates });
        this.lead(rates);
      },
      onPlay: () => player.play(),
      onPause: () => player.pause(),
      onRate: (rate) => {
        if (rate !== player.state.get().speed) player.setSpeed(rate);
      },
      onTime: (seconds) => player.clockTime(videoToScore(seconds, this.offset)),
      onError: (message) => {
        this.state.set({ status: 'error', message, rates: [1] });
        player.followSynth();
      },
    });
  }

  private lead(rates: number[]) {
    const { video } = this;
    const offset = () => this.offset;
    this.player.followClock({
      get duration() {
        return videoToScore(video.duration, offset());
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
      seek: (seconds) => video.seek(scoreToVideo(seconds, offset())),
      play: () => video.play(),
      pause: () => video.pause(),
    });
    this.player.setSpeed(nearestRate(this.player.state.get().speed, rates));
    this.cue();
  }

  /** The first play of the video starts where the tablature is. */
  private cue() {
    this.video.seek(scoreToVideo(this.player.position.get().time, this.offset));
  }

  /** Once the video was started it stays where it is, and the tablature moves. */
  setOffset(offset: number) {
    if (offset === this.offset) return;
    this.offset = offset;
    if (this.state.get().status !== 'ready') return;
    if (!this.video.started) this.cue();
    else this.player.clockTime(videoToScore(this.video.time, offset));
  }

  get videoTime(): number {
    return this.video.time;
  }

  close() {
    this.video.close();
    this.player.followSynth();
  }
}
