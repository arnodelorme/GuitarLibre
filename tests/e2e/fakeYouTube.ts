import type { Page } from '@playwright/test';

/**
 * Stands in for https://www.youtube.com/iframe_api at the network edge, since the tests run
 * offline. It keeps time like the real player: it reports its position only every 250 ms, takes a
 * moment to seek, starts when sent somewhere before its first play, and offers fixed rates.
 * With `giveSound`, a video also plays a sound, and ends with it.
 */
const SCRIPT = `
(() => {
  const RATES = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];
  class Player {
    constructor(element, options) {
      this.options = options; this.state = 5; this.base = 0; this.since = 0; this.rate = 1; this.volume = 100;
      this.shown = 0; this.log = []; window.__video = this;
      const box = document.createElement('div'); box.textContent = 'video ' + options.videoId; element.replaceWith(box); this.box = box;
      const failures = { GONE0000000: 100, NOEMBED0000: 150 };
      setTimeout(() => {
        this.fire('onReady', null);
        const code = failures[options.videoId];
        if (code) this.fire('onError', code);
      }, 50);
      this.sound = (window.__sounds || {})[options.videoId];
      this.timer = setInterval(() => {
        this.shown = this.now();
        if (this.state === 1 && this.shown >= this.getDuration()) this.become(0);
      }, 250);
    }
    /** Plays the sound of the video from where it is now. */
    voice() {
      if (this.source) { this.source.stop(); this.source = null; }
      if (!this.sound || this.state !== 1) return;
      const context = window.__voice || (window.__voice = new AudioContext());
      const buffer = context.createBuffer(1, this.sound.length, 22050);
      buffer.copyToChannel(this.sound, 0);
      this.source = new AudioBufferSourceNode(context, { buffer, playbackRate: this.rate });
      this.source.connect(context.destination);
      this.source.start(0, this.now());
    }
    fire(name, data) { const f = this.options.events[name]; if (f) f({ target: this, data }); }
    now() { return this.state === 1 ? this.base + (performance.now() - this.since) / 1000 * this.rate : this.base; }
    become(state) { this.base = this.now(); this.since = performance.now(); if (state !== this.state) { this.state = state; this.voice(); setTimeout(() => this.fire('onStateChange', state), 0); } }
    playVideo() { this.log.push('play'); this.become(1); }
    pauseVideo() { this.log.push('pause'); if (this.state === 1) this.become(2); }
    seekTo(seconds) {
      this.log.push('seek ' + seconds.toFixed(2));
      setTimeout(() => { const keep = this.state; this.base = seconds; this.since = performance.now(); this.shown = seconds; if (keep !== 1 && keep !== 2) this.become(1); else this.voice(); }, 120);
    }
    getCurrentTime() { return this.shown; }
    getDuration() { return this.sound ? this.sound.length / 22050 : 200; }
    getPlayerState() { return this.state; }
    getPlaybackRate() { return this.rate; }
    setPlaybackRate(rate) { if (!RATES.includes(rate) || rate === this.rate) return; this.base = this.now(); this.since = performance.now(); this.rate = rate; setTimeout(() => this.fire('onPlaybackRateChange', rate), 0); }
    getAvailablePlaybackRates() { return RATES; }
    getVolume() { return this.volume; }
    setVolume(volume) { this.volume = volume; }
    destroy() { this.state = 2; this.voice(); clearInterval(this.timer); this.box.remove(); this.log.push('destroy'); }
  }
  window.YT = { Player };
  setTimeout(() => window.onYouTubeIframeAPIReady && window.onYouTubeIframeAPIReady(), 0);
})();`;

/** What the search service answers: an HTTP status and a body, or null when it cannot be reached. */
export type Answer = (url: URL) => Reply | Promise<Reply>;
type Reply = { status: number; body: unknown } | null;

const PICTURE = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkqPhfDwAEhgGAjR9awgAAAABJRU5ErkJggg==', 'base64');

/** Answers for YouTube, and refuses every other outside address. Returns the addresses asked. */
export async function goOffline(page: Page, youtube: 'works' | 'blocked' = 'works', search: Answer = () => null): Promise<string[]> {
  const asked: string[] = [];
  await page.route(
    (url) => url.hostname !== 'localhost',
    async (route) => {
      const url = new URL(route.request().url());
      asked.push(url.href);
      if (youtube === 'works' && url.href === 'https://www.youtube.com/iframe_api') {
        return route.fulfill({ contentType: 'text/javascript', body: SCRIPT });
      }
      if (url.hostname === 'i.ytimg.com') return route.fulfill({ contentType: 'image/png', body: PICTURE });
      const answer = url.hostname === 'www.googleapis.com' ? await search(url) : null;
      if (answer) return route.fulfill({ status: answer.status, headers: { 'access-control-allow-origin': '*' }, json: answer.body });
      return route.abort();
    },
  );
  return asked;
}

/** Gives videos a sound, at 22,050 samples per second. Call before opening the page. */
export async function giveSound(page: Page, sounds: Record<string, Float32Array>) {
  const packed = Object.entries(sounds).map(([id, sound]) => [id, Buffer.from(Int16Array.from(sound, (value) => value * 32767).buffer).toString('base64')]);
  await page.addInitScript((list) => {
    const unpack = (text: string) => Float32Array.from(new Int16Array(Uint8Array.from(atob(text), (char) => char.charCodeAt(0)).buffer), (value) => value / 32767);
    Object.assign(window, { __sounds: Object.fromEntries(list.map(([id, text]) => [id, unpack(text)])) });
  }, packed);
}
