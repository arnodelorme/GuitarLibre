import { hertzOf } from '../../src/audio/pitch';

/** Repeatable noise between −1 and 1. */
export function noiseSource(seed: number): () => number {
  let state = seed >>> 0 || 1;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 2 ** 31 - 1;
  };
}

export interface Pluck {
  /** Seconds. */
  time: number;
  /** MIDI number, decimals allowed. */
  midi: number;
  /** Seconds before the string is stopped. */
  length?: number;
  gain?: number;
  /** Removes the fundamental, as a small microphone nearly does. */
  noFundamental?: boolean;
}

/**
 * A plucked string after Karplus and Strong (1983), tuned with the all-pass filter of Jaffe and
 * Smith (1983), and picked at a fifth of its length.
 */
export function pluck(sampleRate: number, hertz: number, seconds: number, random: () => number): Float32Array {
  const out = new Float32Array(Math.round(seconds * sampleRate));
  const period = sampleRate / hertz;
  // The averaging filter delays by half a sample.
  let whole = Math.floor(period - 0.5);
  let rest = period - 0.5 - whole;
  if (rest < 0.1) {
    whole -= 1;
    rest += 1;
  }
  const c = (1 - rest) / (1 + rest);
  const burst = Float32Array.from({ length: whole }, () => random());
  const mean = burst.reduce((sum, value) => sum + value, 0) / whole;
  const pick = Math.max(1, Math.round(whole / 5));
  const line = burst.map((value, i) => value - mean - (burst[(i - pick + whole) % whole] - mean) * 0.9);
  // Low strings ring longer: the loss is set per second, not per turn.
  const loss = 10 ** (-3 / (4 * hertz));
  let before = 0;
  let input = 0;
  let output = 0;
  for (let i = 0; i < out.length; i++) {
    const value = line[i % whole];
    out[i] = value;
    const average = (loss * (value + before)) / 2;
    before = value;
    output = c * average + input - c * output;
    input = average;
    line[i % whole] = output;
  }
  return out;
}

/** Takes out one frequency by fitting a sine that dies away with it. */
function removeSine(samples: Float32Array, sampleRate: number, hertz: number) {
  const block = Math.round((sampleRate / hertz) * 4);
  const step = (2 * Math.PI * hertz) / sampleRate;
  const clean = new Float32Array(samples.length);
  const weight = new Float32Array(samples.length);
  for (let start = 0; start + block <= samples.length; start += block >> 1) {
    let a = 0;
    let b = 0;
    for (let i = 0; i < block; i++) {
      a += samples[start + i] * Math.cos(step * i);
      b += samples[start + i] * Math.sin(step * i);
    }
    a *= 2 / block;
    b *= 2 / block;
    for (let i = 0; i < block; i++) {
      const w = Math.sin((Math.PI * (i + 0.5)) / block) ** 2;
      clean[start + i] += w * (samples[start + i] - a * Math.cos(step * i) - b * Math.sin(step * i));
      weight[start + i] += w;
    }
  }
  for (let i = 0; i < samples.length; i++) if (weight[i] > 0.05) samples[i] = clean[i] / weight[i];
}

/** Mixes plucked notes and steady noise. `snr` is in dB, from the loudness of a note at its start. */
export function play(sampleRate: number, seconds: number, plucks: readonly Pluck[], { snr = 40, level = 0.1, seed = 1 } = {}): Float32Array {
  const random = noiseSource(seed);
  const out = new Float32Array(Math.round(seconds * sampleRate));
  for (const { time, midi, length = 1, gain = 1, noFundamental } of plucks) {
    const sound = pluck(sampleRate, hertzOf(midi), length, random);
    if (noFundamental) removeSine(sound, sampleRate, hertzOf(midi));
    const early = sound.subarray(0, Math.round(0.1 * sampleRate));
    const rms = Math.sqrt(early.reduce((sum, value) => sum + value * value, 0) / early.length);
    const first = Math.round(time * sampleRate);
    const fade = Math.round(0.01 * sampleRate);
    for (let i = 0; i < sound.length && first + i < out.length; i++) {
      out[first + i] += ((sound[i] * level * gain) / rms) * Math.min(1, (sound.length - i) / fade);
    }
  }
  // Uniform noise between −a and a has a power of a² / 3.
  const noise = level * 10 ** (-snr / 20) * Math.sqrt(3);
  for (let i = 0; i < out.length; i++) out[i] += noise * random();
  return out;
}
