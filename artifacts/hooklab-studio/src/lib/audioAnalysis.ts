import { guess } from "web-audio-beat-detector";

const NOTE_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];

// Krumhansl–Kessler key profiles (major / minor).
const MAJOR_PROFILE = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
const MINOR_PROFILE = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];

/** In-place iterative radix-2 Cooley–Tukey FFT. Length must be a power of two. */
function fft(re: Float32Array, im: Float32Array): void {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      const tr = re[i];
      re[i] = re[j];
      re[j] = tr;
      const ti = im[i];
      im[i] = im[j];
      im[j] = ti;
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    const wlenRe = Math.cos(ang);
    const wlenIm = Math.sin(ang);
    const half = len >> 1;
    for (let i = 0; i < n; i += len) {
      let wRe = 1;
      let wIm = 0;
      for (let k = 0; k < half; k++) {
        const a = i + k;
        const b = a + half;
        const vRe = re[b] * wRe - im[b] * wIm;
        const vIm = re[b] * wIm + im[b] * wRe;
        re[b] = re[a] - vRe;
        im[b] = im[a] - vIm;
        re[a] += vRe;
        im[a] += vIm;
        const nwRe = wRe * wlenRe - wIm * wlenIm;
        wIm = wRe * wlenIm + wIm * wlenRe;
        wRe = nwRe;
      }
    }
  }
}

function pearson(a: number[], b: number[]): number {
  const n = a.length;
  let sa = 0;
  let sb = 0;
  for (let i = 0; i < n; i++) {
    sa += a[i];
    sb += b[i];
  }
  const ma = sa / n;
  const mb = sb / n;
  let num = 0;
  let da = 0;
  let db = 0;
  for (let i = 0; i < n; i++) {
    const xa = a[i] - ma;
    const xb = b[i] - mb;
    num += xa * xb;
    da += xa * xa;
    db += xb * xb;
  }
  const den = Math.sqrt(da * db);
  return den === 0 ? 0 : num / den;
}

/**
 * Estimate the musical key of an audio buffer using a chromagram derived from
 * an FFT, correlated against the Krumhansl–Kessler key profiles.
 * Returns a label like "B Minor" or "C Major", or null if it can't be estimated.
 */
export async function detectKey(buffer: AudioBuffer): Promise<string | null> {
  const sampleRate = buffer.sampleRate;
  const channel = buffer.getChannelData(0);
  const total = channel.length;
  if (total < 8192) return null;

  const FRAME = 8192;
  const TARGET_FRAMES = 400;
  const span = total - FRAME;
  const hop = Math.max(FRAME >> 1, Math.floor(span / TARGET_FRAMES));

  // Precompute a Hann window.
  const window = new Float32Array(FRAME);
  for (let i = 0; i < FRAME; i++) {
    window[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (FRAME - 1));
  }

  // Map each usable FFT bin to a pitch class (musical range only).
  const minFreq = 55; // ~A1
  const maxFreq = 4186; // ~C8
  const halfBins = FRAME >> 1;
  const binPitchClass = new Int8Array(halfBins).fill(-1);
  for (let b = 1; b < halfBins; b++) {
    const freq = (b * sampleRate) / FRAME;
    if (freq < minFreq || freq > maxFreq) continue;
    const midi = Math.round(69 + 12 * Math.log2(freq / 440));
    binPitchClass[b] = ((midi % 12) + 12) % 12;
  }

  const chroma = new Array(12).fill(0);
  const re = new Float32Array(FRAME);
  const im = new Float32Array(FRAME);
  let frames = 0;

  for (let start = 0; start + FRAME <= total; start += hop) {
    for (let i = 0; i < FRAME; i++) {
      re[i] = channel[start + i] * window[i];
      im[i] = 0;
    }
    fft(re, im);
    for (let b = 1; b < halfBins; b++) {
      const pc = binPitchClass[b];
      if (pc < 0) continue;
      chroma[pc] += Math.sqrt(re[b] * re[b] + im[b] * im[b]);
    }
    frames++;
    // Yield to the event loop periodically so the UI stays responsive.
    if (frames % 32 === 0) await new Promise((r) => setTimeout(r, 0));
  }

  if (frames === 0) return null;

  const sum = chroma.reduce((acc, v) => acc + v, 0);
  if (sum === 0) return null;
  const normChroma = chroma.map((v) => v / sum);

  let bestScore = -Infinity;
  let bestTonic = 0;
  let bestMajor = true;
  for (let tonic = 0; tonic < 12; tonic++) {
    const major = MAJOR_PROFILE.map((_, i) => MAJOR_PROFILE[(i - tonic + 12) % 12]);
    const minor = MINOR_PROFILE.map((_, i) => MINOR_PROFILE[(i - tonic + 12) % 12]);
    const majScore = pearson(normChroma, major);
    const minScore = pearson(normChroma, minor);
    if (majScore > bestScore) {
      bestScore = majScore;
      bestTonic = tonic;
      bestMajor = true;
    }
    if (minScore > bestScore) {
      bestScore = minScore;
      bestTonic = tonic;
      bestMajor = false;
    }
  }

  return `${NOTE_NAMES[bestTonic]} ${bestMajor ? "Major" : "Minor"}`;
}

/** Estimate tempo (BPM) from an audio buffer. Returns null if undetectable. */
export async function detectBpm(buffer: AudioBuffer): Promise<number | null> {
  try {
    const { bpm } = await guess(buffer);
    if (!bpm || !Number.isFinite(bpm)) return null;
    return Math.round(bpm);
  } catch {
    return null;
  }
}

export interface AudioAnalysis {
  key: string | null;
  bpm: number | null;
}

/** Run key + tempo detection together. */
export async function analyzeAudio(buffer: AudioBuffer): Promise<AudioAnalysis> {
  const [bpm, key] = await Promise.all([detectBpm(buffer), detectKey(buffer)]);
  return { key, bpm };
}
