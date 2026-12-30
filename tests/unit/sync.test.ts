import { describe, expect, it } from 'vitest';
import { nearestRate, normalizeOffset, normalizePoints, scoreToVideo, VideoClock, videoToScore } from '../../src/sync/timing';
import { videoIdFromAddress } from '../../src/sync/videoAddress';
import { barAtTick, barsOfRange, rangeOfBars, type BarSpan } from '../../src/notation/bars';

describe('offset', () => {
  it('turns video time into score time and back', () => {
    expect(videoToScore(12.5, 10)).toBeCloseTo(2.5);
    expect(scoreToVideo(2.5, 10)).toBeCloseTo(12.5);
    expect(videoToScore(3, -2)).toBeCloseTo(5);
  });
  it('waits at the start before bar 1, and never leaves the video', () => {
    expect(videoToScore(4, 10)).toBe(0);
    expect(scoreToVideo(1, -5)).toBe(0);
  });
  it('rounds, limits and refuses what is not a number', () => {
    expect(normalizeOffset(1.23456)).toBe(1.23);
    expect(normalizeOffset(0.1 + 0.2)).toBe(0.3);
    expect(normalizeOffset(1e9)).toBe(3600);
    expect(normalizeOffset(NaN)).toBe(0);
    expect(Object.is(normalizeOffset(-0.001), 0)).toBe(true);
  });
});

describe('nearestRate', () => {
  const rates = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];
  it('takes the closest rate, and the slower one on a tie', () => {
    expect(nearestRate(0.8, rates)).toBe(0.75);
    expect(nearestRate(0.625, rates)).toBe(0.5);
    expect(nearestRate(0.7, [1])).toBe(1);
  });
});

describe('VideoClock', () => {
  it('goes on smoothly between coarse reports', () => {
    const clock = new VideoClock();
    let last = 0;
    for (let ms = 0; ms <= 2000; ms += 50) {
      const reported = Math.floor(ms / 250) * 0.25;
      const time = clock.read(reported, ms, 1, true)!;
      expect(time).toBeGreaterThanOrEqual(last);
      expect(Math.abs(time - ms / 1000)).toBeLessThan(0.051);
      last = time;
    }
  });
  it('follows the speed of the video', () => {
    const clock = new VideoClock();
    clock.read(10, 0, 0.5, true);
    expect(clock.read(10, 200, 0.5, true)).toBeCloseTo(10.1);
  });
  it('stops guessing when the reports stop', () => {
    const clock = new VideoClock();
    clock.read(10, 0, 1, true);
    expect(clock.read(10, 60_000, 1, true)).toBeCloseTo(11);
  });
  it('does not guess while paused', () => {
    const clock = new VideoClock();
    clock.read(10, 0, 1, false);
    expect(clock.read(10, 500, 1, false)).toBe(10);
  });
  it('ignores the old position after a seek, but not for ever', () => {
    const clock = new VideoClock();
    clock.read(50, 0, 1, true);
    clock.seek(5, 100);
    expect(clock.read(50.1, 150, 1, true)).toBeNull();
    expect(clock.read(5.05, 400, 1, true)).toBeCloseTo(5.05);
    clock.seek(20, 500);
    expect(clock.read(5.2, 3000, 1, true)).toBeCloseTo(5.2);
  });
  it('accepts a real jump backwards', () => {
    const clock = new VideoClock();
    clock.read(50, 0, 1, true);
    expect(clock.read(20, 50, 1, true)).toBeCloseTo(20);
  });
});

describe('videoIdFromAddress', () => {
  const id = 'abcDEF_-123';
  it.each([
    `https://www.youtube.com/watch?v=${id}&t=42s`,
    `youtube.com/watch?list=x&v=${id}`,
    `https://youtu.be/${id}?si=abc`,
    `https://m.youtube.com/shorts/${id}`,
    `https://www.youtube-nocookie.com/embed/${id}`,
    `https://music.youtube.com/watch?v=${id}`,
    `  ${id} `,
  ])('reads %s', (address) => expect(videoIdFromAddress(address)).toBe(id));
  it.each([
    '',
    'hello',
    'https://vimeo.com/12345678901',
    `https://youtube.com.evil.example/watch?v=${id}`,
    `javascript:alert(1)//youtu.be/${id}`,
    'https://youtu.be/short',
    `https://www.youtube.com/watch?v=${id}<b>`,
  ])('refuses %s', (address) => expect(videoIdFromAddress(address)).toBeNull());
});

describe('bars', () => {
  // Bars 1 and 2 repeated, then bar 3.
  const spans: BarSpan[] = [
    { index: 0, start: 0, end: 100 },
    { index: 1, start: 100, end: 200 },
    { index: 0, start: 200, end: 300 },
    { index: 1, start: 300, end: 400 },
    { index: 2, start: 400, end: 500 },
  ];
  it('finds the written bar of a tick, repeats included', () => {
    expect([0, 99, 100, 250, 399, 400, 9999].map((tick) => barAtTick(spans, tick))).toEqual([0, 0, 1, 0, 1, 2, 2]);
    expect(barAtTick([], 10)).toBe(0);
  });
  it('makes a range of whole bars', () => {
    expect(rangeOfBars(spans, 1, 0)).toEqual({ startTick: 0, endTick: 200 });
    expect(rangeOfBars(spans, 1, 2)).toEqual({ startTick: 100, endTick: 500 });
    expect(rangeOfBars(spans, 0, 7)).toBeNull();
  });
  it('widens a selection to whole bars', () => {
    expect(barsOfRange(spans, { startTick: 50, endTick: 200 })).toEqual({ first: 0, last: 1 });
  });
});

describe('points between a video and the tablature', () => {
  const points = [
    { at: 10, score: 9 },
    { at: 20, score: 20 },
  ];
  it('run straight from one to the next, and at the tempo after the last', () => {
    expect(videoToScore(8, 3, 0.95, points)).toBeCloseTo(4.5);
    expect(videoToScore(18, 3, 0.95, points)).toBeCloseTo(14.5);
    expect(videoToScore(33, 3, 0.95, points)).toBeCloseTo(29.5);
    expect(videoToScore(1, 3, 0.95, points)).toBe(0);
  });
  it('lead back to the same place', () => {
    for (const score of [0, 4, 9, 13.7, 20, 50]) expect(videoToScore(scoreToVideo(score, 3, 0.95, points), 3, 0.95, points)).toBeCloseTo(score);
  });
  it('are left out when they do not go forward', () => {
    expect(normalizePoints([{ at: 0, score: 0 }, ...points, { at: 15, score: 30 }, { at: 25, score: 19 }, { at: 30.00049, score: 31 }])).toEqual([...points, { at: 30, score: 31 }]);
  });
});
