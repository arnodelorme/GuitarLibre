import * as alphaTab from '@coderline/alphatab/core';
import { describe, expect, it } from 'vitest';
import { CLICKS, findDelay } from '../../src/audio/delay';
import { expectedNotes, type ExpectedNote } from '../../src/notation/expected';
import { comparePitch, Judge, percentOf, type Heard, type Verdict } from '../../src/practice/judge';
import { startOfPass, Timeline } from '../../src/practice/timeline';
import { play, type Pluck } from '../signals/guitar';
import { listen } from '../signals/measure';

const RULES = { timing: 0.1, pitch: 0.5, speed: 1 };
const note = (time: number, midi: number, part: Partial<ExpectedNote> = {}): ExpectedNote => ({
  ids: [Math.round(time * 1000)],
  tick: Math.round(time * 960),
  time,
  low: midi,
  high: midi,
  single: true,
  crowded: false,
  ...part,
});
const sound = (time: number, midi: number | null, soft = false): Heard => ({ time, midi, soft });

/** The final verdict on each note, in order, where ‘-’ is a note that was not judged. */
function judge(notes: ExpectedNote[], heard: Heard[], rules = RULES, until = Infinity) {
  const verdicts = new Map<ExpectedNote, Verdict>();
  const made = new Judge(notes, rules, (one, verdict) => verdicts.set(one, verdict));
  for (const one of heard) {
    made.settle(one.time);
    made.hear(one);
  }
  made.settle(until);
  return { verdicts: notes.map((one) => verdicts.get(one) ?? '-'), judge: made };
}

describe('Judge', () => {
  const tune = [note(0, 60), note(0.5, 62), note(1, 64), note(1.5, 65)];

  it('tells right, early, late, wrong and missed notes apart', () => {
    const { verdicts, judge: made } = judge(tune, [sound(-0.15, 60), sound(0.55, 62.2), sound(1.18, 64)]);
    expect(verdicts).toEqual(['early', 'right', 'late', 'missed']);
    expect(made.tally).toEqual({ right: 1, offTime: 2, wrong: 0, missed: 1, unsure: 0 });
    expect(judge(tune, [sound(0, 61)]).verdicts[0]).toBe('wrong');
  });
  it('never calls a doubtful sound wrong', () => {
    const doubtful = [sound(0, null), sound(0, 72), sound(0, 48), sound(0, 79.02), sound(0, 60.6), sound(0, 63, true)];
    for (const heard of doubtful) expect(['unsure', 'missed']).toContain(judge(tune, [heard]).verdicts[0]);
    expect(judge([note(0, 60, { crowded: true })], [sound(0, 63)]).verdicts).toEqual(['unsure']);
  });
  it('lets a right note replace a wrong one, never the other way', () => {
    expect(judge(tune, [sound(-0.05, 61), sound(0.05, 60)]).verdicts[0]).toBe('right');
    expect(judge(tune, [sound(-0.05, 60), sound(0.05, 61)]).verdicts[0]).toBe('right');
  });
  it('does not judge chords, nor blame sounds next to them', () => {
    const chord = note(0.5, 40, { high: 64, single: false });
    expect(judge([note(0, 60), chord, note(1, 62)], [sound(0, 60), sound(0.5, 45), sound(0.6, 47), sound(1, 62)]).verdicts).toEqual(['right', '-', 'right']);
  });
  it('counts each of the repeated notes once', () => {
    const same = [0, 0.25, 0.5, 0.75].map((time) => note(time, 60));
    expect(judge(same, [0.02, 0.27, 0.52, 0.77].map((time) => sound(time, 60))).verdicts).toEqual(['right', 'right', 'right', 'right']);
    expect(judge(same, [0.02, 0.52].map((time) => sound(time, 60))).verdicts).toEqual(['right', 'missed', 'right', 'missed']);
  });
  it('measures time as the player feels it when the music is slow', () => {
    // At half speed, 0.15 s of the score last 0.3 s.
    expect(judge(tune, [sound(0.15, 60)], { ...RULES, speed: 0.5 }).verdicts[0]).toBe('late');
    expect(judge(tune, [sound(0.04, 60)], { ...RULES, speed: 0.5 }).verdicts[0]).toBe('right');
  });
  it('accepts every pitch of a bend', () => {
    const bend = note(0, 62, { high: 64 });
    expect([61.7, 63, 64.4, 66].map((midi) => comparePitch(bend, { midi, soft: false }, 0.5))).toEqual(['right', 'right', 'right', 'wrong']);
  });
  it('leaves alone the notes that were not reached', () => {
    expect(judge(tune, [], RULES, 0.6).verdicts).toEqual(['missed', '-', '-', '-']);
  });
  it('gives half a point off the beat, and nothing for or against a doubt', () => {
    expect(percentOf({ right: 3, offTime: 2, wrong: 0, missed: 0, unsure: 9 })).toBe(80);
    expect(percentOf({ right: 0, offTime: 0, wrong: 0, missed: 0, unsure: 4 })).toBeNull();
  });
});

describe('from the sound to the colors', () => {
  const pitches = [40, 43, 45, 46, 47, 50, 52, 55, 57, 59, 62, 64, 67, 69, 71, 74, 76, 79, 81, 76, 72, 69, 64, 60, 57, 52, 48, 45, 41, 40];
  const notes = pitches.map((midi, i) => note(0.5 + i * 0.3, midi));
  const perform = (change: (pluck: Pluck, i: number) => Partial<Pluck> | null) =>
    pitches.flatMap((midi, i) => {
      const pluck = { time: 0.5 + i * 0.3, midi, length: 0.29 };
      const changed = change(pluck, i);
      return changed ? [{ ...pluck, ...changed }] : [];
    });
  const color = (sampleRate: number, plucks: Pluck[], options = {}) => judge(notes, listen(sampleRate, play(sampleRate, 10, plucks, options), 40)).verdicts;

  it.each([44100, 48000])('gives the colors a teacher would, at %i Hz', (sampleRate) => {
    const good = color(sampleRate, perform(() => ({})), { snr: 25 });
    expect(good.filter((verdict) => verdict === 'wrong')).toEqual([]);
    expect(good.filter((verdict) => verdict === 'right').length).toBeGreaterThanOrEqual(29);

    // Every fifth note: one fret too high, 150 ms late, 150 ms early, or left out.
    const faults = perform((pluck, i) => (i % 5 !== 2 ? {} : [{ midi: pluck.midi + 1 }, { time: pluck.time + 0.15, length: 0.14 }, { time: pluck.time - 0.15 }, null][(i - 2) / 5 % 4]));
    // The string is stopped when the next note comes early.
    for (let i = 1; i < faults.length; i++) faults[i - 1].length = Math.min(faults[i - 1].length!, faults[i].time - faults[i - 1].time - 0.005);
    const seen = color(sampleRate, faults, { snr: 25 });
    expect([2, 7, 12, 17, 22, 27].map((i) => seen[i])).toEqual(['wrong', 'late', 'early', 'missed', 'wrong', 'late']);
    expect(seen.filter((verdict, i) => i % 5 !== 2 && verdict === 'wrong')).toEqual([]);
  });
  it('has no red note when an octave is played instead', () => {
    expect(color(48000, perform((pluck) => ({ midi: pluck.midi + 12 })))).not.toContain('wrong');
  });
});

describe('Timeline', () => {
  it('trusts the most advanced report, since a busy page gets them late', () => {
    const line = new Timeline();
    for (let i = 0; i < 100; i++) line.report(10 + i * 0.05 + (i % 3) * 0.04, i * 0.05, 1);
    expect(line.find(12.02)!.score).toBeCloseTo(2.02, 2);
  });
  it('waits through the count-in', () => {
    const line = new Timeline();
    for (let i = 0; i < 20; i++) line.report(5 + i * 0.05, 0, 1);
    expect(line.find(5.5)).toBeNull();
    expect(line.young(6)).toBe(true);
    for (let i = 1; i < 20; i++) line.report(5.95 + i * 0.05, i * 0.05, 1);
    expect(line.find(6.2)!.score).toBeCloseTo(0.25, 2);
    // A note played just before the first beat.
    expect(line.find(5.9)!.score).toBeCloseTo(-0.05, 2);
  });
  it('follows the speed and starts a new stretch at each turn of a loop', () => {
    const line = new Timeline();
    const loop = (i: number) => ((i * 0.05) % 2) * 0.5;
    for (let i = 0; i < 100; i++) line.report(i * 0.05, loop(i), 0.5);
    const [one, two] = [line.find(1)!, line.find(3)!];
    expect(one.score).toBeCloseTo(0.5, 2);
    expect(two.score).toBeCloseTo(0.5, 2);
    expect(two.stretch).toBeGreaterThan(one.stretch);
    // Just before the turn, the time counted back from the second stretch.
    expect(line.findIn(two.stretch, 1.95)).toBeCloseTo(-0.025, 2);
  });
});

describe('startOfPass', () => {
  it('counts the first note, although the first report comes after it', () => {
    expect(startOfPass(0.064, null, 1)).toBeLessThanOrEqual(0);
    expect(startOfPass(4.128, 4, 1)).toBe(4);
    expect(startOfPass(4.35, 4, 1)).toBe(4);
    // Started in the middle of the loop.
    expect(startOfPass(6, 4, 1)).toBeCloseTo(5.87, 2);
  });
});

describe('findDelay', () => {
  it('finds the delay among other noises', () => {
    const heard = [...CLICKS.map((click, i) => 20 + click + 0.123 + (i % 2) * 0.004), 20.3, 21.9, 22.05, 23.5].sort((a, b) => a - b);
    expect(findDelay(20, heard)).toBeCloseTo(0.125, 2);
    expect(findDelay(20, heard.filter((_, i) => i !== 1 && i !== 6))).toBeCloseTo(0.125, 2);
  });
  it('gives none when the clicks were not heard', () => {
    expect(findDelay(20, [])).toBeNull();
    expect(findDelay(20, [20.1, 20.7, 21.3, 21.9, 22.5, 23.1, 23.7, 24.3])).toBeNull();
  });
});

describe('expectedNotes', () => {
  function read(tex: string, track = 0) {
    const settings = new alphaTab.Settings();
    const score = alphaTab.importer.ScoreLoader.loadAlphaTex(tex, settings);
    const generator = new alphaTab.midi.MidiFileGenerator(score, settings, new alphaTab.midi.AlphaSynthMidiFileHandler(new alphaTab.midi.MidiFile()));
    generator.generate();
    generator.tickLookup.updateSyncPoints([]);
    return expectedNotes(score.tracks[track], generator.tickLookup);
  }
  const brief = (notes: ExpectedNote[]) => notes.map(({ low, time }) => [low, Math.round(time * 1000) / 1000]);

  it('gives pitches and times, with tempo changes and repeats', () => {
    expect(brief(read('\\tempo 120 . \\ro 0.6.4 1.6.4 r.4 3.1.4 | \\rc 2 \\tempo 60 0.5.2 0.4.2'))).toEqual([
      [40, 0], [41, 0.5], [67, 1.5], [45, 2], [50, 4],
      [40, 6], [41, 6.5], [67, 7.5], [45, 8], [50, 10],
    ]);
  });
  it('skips tied and dead notes, and does not judge chords or grace notes', () => {
    const notes = read('\\tempo 60 . 0.6.4 -.6.4 x.5.4 (0.4 2.3).4 | 1.2.4{gr} 3.2.4 r.2');
    expect(notes.map(({ low, single }) => [low, single])).toEqual([[40, true], [50, false], [60, false], [62, true]]);
  });
  it('knows a shuffle, a capo and a bend', () => {
    const [first, second] = read('\\tempo 60 . \\tf triplet8th 0.6.8 0.6.8 r.4 r.2');
    expect([first.time, second.time].map((time) => time.toFixed(2))).toEqual(['0.00', '0.67']);
    expect(read('\\tempo 60 \\capo 2 . 0.6.4')[0].low).toBe(42);
    const [bent] = read('\\tempo 60 . 7.3{b (0 4)}.4');
    expect([bent.low, bent.high]).toEqual([62, 64]);
  });
  it('knows when another note still sounds, and has nothing for drums', () => {
    expect(read('\\tempo 60 . 0.6{lr}.4 0.5.4').map((one) => one.crowded)).toEqual([false, true]);
    expect(read('\\tempo 60 . 0.6.4 0.5.4').map((one) => one.crowded)).toEqual([false, false]);
    expect(read('\\track { instrument percussion } \\articulation defaults . KickHit.4')).toEqual([]);
  });
});
