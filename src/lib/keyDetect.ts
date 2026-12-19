// Browser-only musical key detection via chroma + Krumhansl-Schmuckler profiles.
// No external deps. Uses Web Audio API + Goertzel algorithm.

import { fft } from "./audioFeatures";

const NOTES = ["C","C#","D","D#","E","F","F#","G","G#","A","A#","B"];

// Krumhansl-Schmuckler key profiles
const MAJOR = [6.35,2.23,3.48,2.33,4.38,4.09,2.52,5.19,2.39,3.66,2.29,2.88];
const MINOR = [6.33,2.68,3.52,5.38,2.60,3.53,2.54,4.75,3.98,2.69,3.34,3.17];

function correlate(a: number[], b: number[]): number {
  const n = a.length;
  let sa=0,sb=0; for (let i=0;i<n;i++){sa+=a[i];sb+=b[i];}
  const ma=sa/n, mb=sb/n;
  let num=0,da=0,db=0;
  for (let i=0;i<n;i++){const x=a[i]-ma,y=b[i]-mb;num+=x*y;da+=x*x;db+=y*y;}
  return num/Math.sqrt(da*db||1);
}

function goertzelPower(samples: Float32Array, sr: number, freq: number): number {
  const N = samples.length;
  const k = Math.round((N * freq) / sr);
  const w = (2 * Math.PI * k) / N;
  const coeff = 2 * Math.cos(w);
  let s1 = 0, s2 = 0;
  for (let i = 0; i < N; i++) {
    const s0 = samples[i] + coeff * s1 - s2;
    s2 = s1; s1 = s0;
  }
  return s1*s1 + s2*s2 - coeff*s1*s2;
}

export type KeyDetection = {
  key: string;          // "E minor"
  tonic: string;
  mode: "major" | "minor";
  confidence: number;   // 0..1 (winner / runner-up margin)
};

/**
 * Key from decoded samples. Only clear spectral peaks (actual notes) count
 * towards the pitch profile, so drums, noise and single drones return null
 * instead of a guessed key.
 */
export function detectKeyFromSamples(mono: Float32Array, sr: number): KeyDetection | null {
  const len = mono.length;
  // ~0.37 s windows: fine enough to separate semitones from A2 upwards.
  const N = 2 ** Math.ceil(Math.log2(sr * 0.3));
  if (len < N * 4) return null;

  const span = Math.min(len, Math.floor(90 * sr));
  const start = Math.floor((len - span) / 2);
  const frames = Math.min(64, Math.floor(span / N));
  const stride = Math.floor(span / frames);
  const binHz = sr / N;
  const kLo = Math.max(2, Math.ceil(100 / binHz));
  const kHi = Math.min(N / 2 - 2, Math.floor(2000 / binHz));
  const R = 8; // neighbourhood for the local noise floor

  const hann = new Float32Array(N);
  for (let i = 0; i < N; i++) hann[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (N - 1));
  const re = new Float32Array(N);
  const im = new Float32Array(N);
  const mag = new Float32Array(N / 2);
  const chroma: number[] = new Array(12).fill(0);
  let used = 0;
  let peaks = 0;

  for (let f = 0; f < frames; f++) {
    const off = start + f * stride;
    let sum = 0;
    for (let i = 0; i < N; i++) {
      const v = mono[off + i];
      re[i] = v * hann[i];
      im[i] = 0;
      sum += v * v;
    }
    if (Math.sqrt(sum / N) < 0.005) continue;
    fft(re, im);
    for (let k = 0; k < N / 2; k++) mag[k] = Math.sqrt(re[k] * re[k] + im[k] * im[k]);
    used++;

    let local = 0;
    for (let k = kLo - R; k <= kLo + R; k++) local += mag[Math.max(0, k)];
    for (let k = kLo; k <= kHi; k++) {
      if (k > kLo) local += mag[Math.min(N / 2 - 1, k + R)] - mag[Math.max(0, k - R - 1)];
      const m = mag[k];
      // A note: a local maximum standing well clear of its surroundings.
      if (m <= mag[k - 1] || m < mag[k + 1] || m < (local / (2 * R + 1)) * 3) continue;
      const semis = 12 * Math.log2((k * binHz) / 440);
      const nearest = Math.round(semis);
      const cents = Math.abs(semis - nearest) * 100;
      if (cents > 40) continue;
      // semis is relative to A; +9 moves the origin to C.
      chroma[(((nearest + 9) % 12) + 12) % 12] += m * m * Math.cos((cents / 40) * (Math.PI / 2));
      peaks++;
    }
  }
  if (used < 4 || peaks < used * 2) return null;

  for (let i = 0; i < 12; i++) chroma[i] = Math.sqrt(chroma[i]);
  const max = Math.max(...chroma);
  if (max <= 0) return null;
  for (let i = 0; i < 12; i++) chroma[i] /= max;
  // A key needs at least three distinct notes.
  if (chroma.filter((c) => c >= 0.2).length < 3) return null;

  // Correlate with each rotation of major/minor profiles
  let best = { score: -Infinity, tonic: 0, mode: "major" as "major" | "minor" };
  let runnerUp = -Infinity;
  const consider = (score: number, tonic: number, mode: "major" | "minor") => {
    if (score > best.score) {
      runnerUp = best.score;
      best = { score, tonic, mode };
    } else if (score > runnerUp) runnerUp = score;
  };
  for (let t = 0; t < 12; t++) {
    consider(correlate(chroma, MAJOR.slice(-t).concat(MAJOR.slice(0, MAJOR.length - t))), t, "major");
    consider(correlate(chroma, MINOR.slice(-t).concat(MINOR.slice(0, MINOR.length - t))), t, "minor");
  }
  const tonic = NOTES[best.tonic];
  const margin = best.score - runnerUp;
  const confidence = Math.max(0, Math.min(1, margin * 4)); // crude scaling
  if (best.score < 0.5 || confidence < 0.05) return null;
  return { key: `${tonic} ${best.mode}`, tonic, mode: best.mode, confidence };
}

export async function detectKey(file: File, preDecoded?: AudioBuffer | null): Promise<KeyDetection | null> {
  if (typeof window === "undefined") return null;
  try {
    let audio: AudioBuffer | null = preDecoded ?? null;
    if (!audio) {
      const { decodeOnce } = await import("./audioDecode");
      audio = await decodeOnce(file);
    }
    if (!audio) return null;

    // Mono mix
    const ch = audio.numberOfChannels;
    const len = audio.length;
    const mono = new Float32Array(len);
    for (let c = 0; c < ch; c++) {
      const data = audio.getChannelData(c);
      for (let i = 0; i < len; i++) mono[i] += data[i] / ch;
    }
    return detectKeyFromSamples(mono, audio.sampleRate);
  } catch (e) {
    console.warn("[keyDetect] failed", e);
    return null;
  }
}

// ---------- Pitch center (YIN-lite autocorrelation) ----------

export type PitchCenter = { note: string; hz: number };

function hzToNote(hz: number): string {
  const A4 = 440;
  const semis = Math.round(12 * Math.log2(hz / A4)) + 57; // MIDI 69 = A4 → semis 57 from C0
  const octave = Math.floor(semis / 12);
  const name = NOTES[((semis % 12) + 12) % 12];
  return `${name}${octave}`;
}

function autocorrPitch(samples: Float32Array, sr: number): number | null {
  const minHz = 70, maxHz = 600;
  const minLag = Math.floor(sr / maxHz), maxLag = Math.floor(sr / minHz);
  // RMS gate
  let rms = 0; for (let i = 0; i < samples.length; i += 16) rms += samples[i] * samples[i];
  if (Math.sqrt(rms / (samples.length / 16)) < 0.005) return null;

  let bestLag = -1, bestVal = 0;
  for (let lag = minLag; lag <= maxLag; lag++) {
    let sum = 0;
    const n = samples.length - lag;
    for (let i = 0; i < n; i += 2) sum += samples[i] * samples[i + lag];
    if (sum > bestVal) { bestVal = sum; bestLag = lag; }
  }
  if (bestLag < 0 || bestVal <= 0) return null;
  return sr / bestLag;
}

export async function detectPitchCenter(file: File, preDecoded?: AudioBuffer | null): Promise<PitchCenter | null> {
  if (typeof window === "undefined") return null;
  try {
    let audio: AudioBuffer | null = preDecoded ?? null;
    if (!audio) {
      const { decodeOnce } = await import("./audioDecode");
      audio = await decodeOnce(file);
    }
    if (!audio) return null;

    const ch = audio.numberOfChannels, len = audio.length;
    const mono = new Float32Array(len);
    for (let c = 0; c < ch; c++) {
      const data = audio.getChannelData(c);
      for (let i = 0; i < len; i++) mono[i] += data[i] / ch;
    }
    const sr = audio.sampleRate;
    const winLen = Math.floor(sr * 1.0); // 1s windows
    const totalWindows = Math.min(8, Math.floor(len / winLen));
    if (totalWindows === 0) return null;

    const startBase = Math.max(0, Math.floor((len - totalWindows * winLen) / 2));
    const pitches: number[] = [];
    for (let w = 0; w < totalWindows; w++) {
      const seg = mono.subarray(startBase + w * winLen, startBase + (w + 1) * winLen);
      const p = autocorrPitch(seg, sr);
      if (p && p > 60 && p < 800) pitches.push(p);
    }
    if (pitches.length === 0) return null;
    pitches.sort((a, b) => a - b);
    const median = pitches[Math.floor(pitches.length / 2)];
    return { note: hzToNote(median), hz: median };
  } catch (e) {
    console.warn("[detectPitchCenter] failed", e);
    return null;
  }
}
