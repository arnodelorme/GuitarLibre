import { afterAll, describe, expect, it } from 'vitest';
import { NoteDetector, related, windowFor, type HeardNote } from '../../src/audio/detector';
import { nameOf } from '../../src/audio/pitch';
import { noiseSource, play, type Pluck } from '../signals/guitar';
import { listen, measure, type Rates } from '../signals/measure';

const RATES = [44100, 48000];
const GUITAR = { low: 40, high: 88 };
const BASS = { low: 28, high: 55 };

/** A chromatic run with uneven gaps, each string stopped just before the next note. */
function run({ low, high }: { low: number; high: number }, change: (pluck: Pluck, index: number) => Pluck = (pluck) => pluck): { plucks: Pluck[]; seconds: number } {
  let time = 0.3;
  const plucks = Array.from({ length: high - low + 1 }, (_, index) => {
    const gap = 0.3 + (index % 7) * 0.0137;
    const pluck = change({ time, midi: low + index, length: gap - 0.02 }, index);
    time += gap;
    return pluck;
  });
  return { plucks, seconds: time + 0.3 };
}

const report: string[] = [];
function rate(name: string, sampleRate: number, plucks: Pluck[], seconds: number, lowest: number, options = {}): Rates {
  const rates = measure(plucks, listen(sampleRate, play(sampleRate, seconds, plucks, options), lowest));
  report.push(
    `| ${name} | ${sampleRate / 1000} kHz | ${rates.notes} | ${rates.right} | ${rates.wrong} | ${rates.octave} | ${rates.unsure} | ${rates.missed} | ${rates.extra} | ${rates.right > 0 ? `${rates.medianMs.toFixed(1)} / ${rates.worstMs.toFixed(1)} | ${rates.worstCents.toFixed(1)}` : '– | –'} |`,
  );
  return rates;
}
afterAll(() => {
  console.log(['| Signal | Rate | Notes | Right | Wrong | Octave | Not sure | Missed | Extra | Time error, ms (median / worst) | Worst cents |', '|---|---|---|---|---|---|---|---|---|---|---|', ...report].join('\n'));
});

describe.each(RATES)('plucked strings at %i Hz', (sampleRate) => {
  /** No wrong pitch at all, and nearly every note found. */
  const good = (rates: Rates, found = 0.97) => {
    expect(rates.wrong, 'wrong').toBe(0);
    expect(rates.extra, 'extra').toBe(0);
    expect(rates.right / rates.notes, 'found').toBeGreaterThanOrEqual(found);
    expect(rates.worstMs).toBeLessThan(15);
  };

  it('names every note of the guitar', () => {
    const { plucks, seconds } = run(GUITAR);
    const rates = rate('Guitar, E2 to E6', sampleRate, plucks, seconds, GUITAR.low);
    good(rates);
    expect(rates.worstCents).toBeLessThan(5);
  });
  it('names every note of the bass', () => {
    const { plucks, seconds } = run(BASS);
    good(rate('Bass, E1 to G3', sampleRate, plucks, seconds, BASS.low));
  });
  it('names them in noise', () => {
    const { plucks, seconds } = run(GUITAR);
    good(rate('Noise, 20 dB below', sampleRate, plucks, seconds, GUITAR.low, { snr: 20 }));
    good(rate('Noise, 10 dB below', sampleRate, plucks, seconds, GUITAR.low, { snr: 10 }), 0.9);
  });
  it('never invents a pitch when the noise is as loud as the guitar', () => {
    const { plucks, seconds } = run(GUITAR);
    const rates = rate('Noise as loud', sampleRate, plucks, seconds, GUITAR.low, { snr: 0 });
    expect(rates.wrong).toBe(0);
    expect(rates.extra).toBe(0);
  });
  it('names them on a quiet input', () => {
    const { plucks, seconds } = run(GUITAR);
    good(rate('Quiet input, −46 dB', sampleRate, plucks, seconds, GUITAR.low, { level: 0.005 }));
  });
  it('measures strings that are out of tune', () => {
    const { plucks, seconds } = run(GUITAR, (pluck, index) => ({ ...pluck, midi: pluck.midi + [-0.3, -0.15, 0.15, 0.3][index % 4] }));
    const rates = rate('Out of tune, 15 and 30 cents', sampleRate, plucks, seconds, GUITAR.low);
    good(rates);
    expect(rates.worstCents).toBeLessThan(5);
  });
  it('is not fooled by a missing fundamental', () => {
    const { plucks, seconds } = run({ low: 40, high: 76 }, (pluck) => ({ ...pluck, noFundamental: true }));
    const rates = rate('No fundamental, E2 to E5', sampleRate, plucks, seconds, GUITAR.low);
    // Without its fundamental, a string with weak odd harmonics is an octave higher. The judge
    // takes octaves for doubtful, so this never gives a red note.
    expect(rates.wrong).toBe(rates.octave);
    expect(rates.octave).toBeLessThanOrEqual(1);
    expect(rates.right / rates.notes).toBeGreaterThanOrEqual(0.97);
  });
  it('hears each of the repeated notes', () => {
    const plucks = [40, 52, 64, 76].flatMap((midi, string) =>
      // Four at 250 ms, then four at 160 ms.
      Array.from({ length: 8 }, (_, i) => ({ time: 0.3 + string * 2 + Math.min(i, 4) * 0.25 + Math.max(0, i - 4) * 0.16, midi, length: i < 4 ? 0.25 : 0.16 })),
    );
    good(rate('Repeated notes, 160 to 250 ms', sampleRate, plucks, 8.5, GUITAR.low), 0.9);
  });
  it('hears a new note over a string that still rings', () => {
    const { plucks, seconds } = run(GUITAR, (pluck) => ({ ...pluck, length: 0.9 }));
    const rates = rate('The last strings still ring', sampleRate, plucks, seconds, GUITAR.low);
    // Several strings at once are not promised. What matters is that few pitches are invented.
    expect(rates.wrong / rates.notes).toBeLessThan(0.1);
  });
});

describe('detector', () => {
  it('hears nothing in silence, hum or hiss', () => {
    const second = 48000;
    expect(listen(48000, new Float32Array(3 * second), 40)).toEqual([]);
    const random = noiseSource(7);
    const hiss = Float32Array.from({ length: 5 * second }, () => 0.02 * random());
    expect(listen(48000, hiss, 40).filter((note) => note.midi !== null)).toEqual([]);
    const hum = Float32Array.from({ length: 5 * second }, (_, i) => 0.0004 * Math.sin((2 * Math.PI * 50 * i) / second));
    expect(listen(48000, hum, 40)).toEqual([]);
  });
  it('hears a hammer-on as a soft note', () => {
    // The pitch moves up two semitones while the string sounds.
    let phase = 0;
    const sound = Float32Array.from({ length: 48000 }, (_, i) => {
      if (i < 9600) return 0;
      phase += (2 * Math.PI * (i < 28800 ? 220 : 246.94)) / 48000;
      return 0.2 * (Math.sin(phase) + 0.5 * Math.sin(2 * phase)) * Math.exp(-(i - 9600) / 60000);
    });
    const notes = listen(48000, sound, 40).filter((note) => note.midi !== null);
    expect(notes.map((note) => nameOf(note.midi!))).toEqual(['A3', 'B3']);
    expect(notes[1].time).toBeGreaterThan(0.55);
    expect(notes[1].time).toBeLessThan(0.65);
  });
  it('starts again after a gap, and says until when all is known', () => {
    const heard: HeardNote[] = [];
    const detector = new NoteDetector(48000, 80, (note) => heard.push(note));
    const sound = play(48000, 1, [{ time: 0.2, midi: 45 }]);
    detector.push(sound.subarray(0, 10000), 0);
    // The attack is at sample 9600: too little was heard to name it, and it is not settled.
    expect(detector.settled).toBeLessThan(0.2);
    detector.push(sound, 480000);
    expect(heard).toHaveLength(1);
    expect(heard[0].time).toBeCloseTo(10.2, 1);
    expect(detector.settled).toBeGreaterThan(10.9);
  });
  it('takes a window of three periods of the lowest note', () => {
    expect(windowFor(44100, 82.4)).toBe(2048);
    expect(windowFor(48000, 82.4)).toBe(2048);
    expect(windowFor(44100, 41.2)).toBe(4096);
    expect(windowFor(48000, 41.2)).toBe(8192 / 2);
    expect(windowFor(96000, 82.4)).toBe(4096);
  });
  it('knows which notes are easily confused', () => {
    expect([12, 19, 24, -12].map((gap) => related(60, 60 + gap))).toEqual([true, true, true, true]);
    expect([1, 2, 5, 7, 11, 13].some((gap) => related(60, 60 + gap))).toBe(false);
  });
});
