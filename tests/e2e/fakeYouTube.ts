import type { Page } from '@playwright/test';

/**
 * Stands in for https://www.youtube.com/iframe_api at the network edge, since the tests run
 * offline. It keeps time like the real player: it reports its position only every 250 ms, takes a
 * moment to seek, starts when sent somewhere before its first play, and offers fixed rates.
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
      this.timer = setInterval(() => { this.shown = this.now(); }, 250);
    }
    fire(name, data) { const f = this.options.events[name]; if (f) f({ target: this, data }); }
    now() { return this.state === 1 ? this.base + (performance.now() - this.since) / 1000 * this.rate : this.base; }
    become(state) { this.base = this.now(); this.since = performance.now(); if (state !== this.state) { this.state = state; setTimeout(() => this.fire('onStateChange', state), 0); } }
    playVideo() { this.log.push('play'); this.become(1); }
    pauseVideo() { this.log.push('pause'); if (this.state === 1) this.become(2); }
    seekTo(seconds) {
      this.log.push('seek ' + seconds.toFixed(2));
      setTimeout(() => { const keep = this.state; this.base = seconds; this.since = performance.now(); this.shown = seconds; if (keep !== 1 && keep !== 2) this.become(1); }, 120);
    }
    getCurrentTime() { return this.shown; }
    getDuration() { return 200; }
    getPlayerState() { return this.state; }
    getPlaybackRate() { return this.rate; }
    setPlaybackRate(rate) { if (!RATES.includes(rate) || rate === this.rate) return; this.base = this.now(); this.since = performance.now(); this.rate = rate; setTimeout(() => this.fire('onPlaybackRateChange', rate), 0); }
    getAvailablePlaybackRates() { return RATES; }
    getVolume() { return this.volume; }
    setVolume(volume) { this.volume = volume; }
    destroy() { clearInterval(this.timer); this.box.remove(); this.log.push('destroy'); }
  }
  window.YT = { Player };
  setTimeout(() => window.onYouTubeIframeAPIReady && window.onYouTubeIframeAPIReady(), 0);
})();`;

/** Answers for YouTube, and refuses every other outside address. Returns the addresses asked. */
export async function goOffline(page: Page, youtube: 'works' | 'blocked' = 'works'): Promise<string[]> {
  const asked: string[] = [];
  await page.route(
    (url) => url.hostname !== 'localhost',
    (route) => {
      asked.push(route.request().url());
      if (youtube === 'works' && route.request().url() === 'https://www.youtube.com/iframe_api') {
        return route.fulfill({ contentType: 'text/javascript', body: SCRIPT });
      }
      return route.abort();
    },
  );
  return asked;
}
