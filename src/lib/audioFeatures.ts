// Lightweight audio feature extraction (Web Audio only, no deps).
import { estimateTempo, type TempoEstimate } from "./audioSignature";
// FFT windows spread across the full track, plus envelope/transient stats.

export type AudioBands = { bass: number; mid: number; treble: number };

export type AudioFeatures = {
  // legacy core (kept for back-compat with mood detection)
  rms: number;            // 0..1 loudness
  brightness: number;     // 0..1 spectral centroid normalized
  bands: AudioBands;      // 0..1 each (sums to ~1)
  energy: number;         // 0..100
  durationSec: number;

  // extended ----------------------------------------------------------
  loudness: number;            // alias of rms, 0..1
  peakLevel: number;           // 0..1 absolute max
  dynamicRange: number;        // 0..1 peak − rms
  bassEnergy: number;          // 0..1
  midEnergy: number;           // 0..1
  trebleEnergy: number;        // 0..1
  lowEndDensity: number;       // 0..1 (bass band fullness)
  midrangeDensity: number;     // 0..1
  highFrequencySparkle: number;// 0..1
  transientIntensity: number;  // 0..1 attack/onset density
  rhythmIntensity: number;     // 0..1 envelope autocorr peak
  zeroCrossingRate: number;    // 0..1
  /** BPM from rhythmic onsets; null unless the reading is reliable. */
  estimatedTempo: number | null;
  /** False when the mix reading is too short, silent, or otherwise unrepresentative. */
  frequencyBalanceRepresentative: boolean;

  // composite scores --------------------------------------------------
  densityScore: number;        // 0..1 fullness
  energyScore: number;         // 0..100 (== energy)
  warmthScore: number;         // 0..1
  darknessScore: number;       // 0..1
  softnessScore: number;       // 0..1
  aggressionScore: number;     // 0..1
};

async function decode(file: File): Promise<AudioBuffer | null> {
  if (typeof window === "undefined") return null;
  const Ctx = (window as unknown as { AudioContext: typeof AudioContext; webkitAudioContext?: typeof AudioContext }).AudioContext
    ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  const ctx = new Ctx();
  try {
    const buf = await file.arrayBuffer();
    const audio = await ctx.decodeAudioData(buf.slice(0));
    return audio;
  } finally {
    void ctx.close();
  }
}

function toMono(audio: AudioBuffer): Float32Array {
  const ch = audio.numberOfChannels, len = audio.length;
  const mono = new Float32Array(len);
  for (let c = 0; c < ch; c++) {
    const data = audio.getChannelData(c);
    for (let i = 0; i < len; i++) mono[i] += data[i] / ch;
  }
  return mono;
}

// In-place radix-2 FFT (Cooley–Tukey).
export function fft(re: Float32Array, im: Float32Array) {
  const N = re.length;
  for (let i = 1, j = 0; i < N; i++) {
    let bit = N >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
  }
  for (let len = 2; len <= N; len <<= 1) {
    const ang = -2 * Math.PI / len;
    const wlr = Math.cos(ang), wli = Math.sin(ang);
    for (let i = 0; i < N; i += len) {
      let wr = 1, wi = 0;
      for (let k = 0; k < len / 2; k++) {
        const ur = re[i + k], ui = im[i + k];
        const vr = re[i + k + len / 2] * wr - im[i + k + len / 2] * wi;
        const vi = re[i + k + len / 2] * wi + im[i + k + len / 2] * wr;
        re[i + k] = ur + vr; im[i + k] = ui + vi;
        re[i + k + len / 2] = ur - vr; im[i + k + len / 2] = ui - vi;
        const nwr = wr * wlr - wi * wli, nwi = wr * wli + wi * wlr;
        wr = nwr; wi = nwi;
      }
    }
  }
}

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

/** Multi-window sampling for Shape an Aura. Independent of the legacy mid-track FFT. */
export const MOOD_WINDOW_SEC = 6;
export const MOOD_WINDOW_MAX = 12;
export const MOOD_WINDOW_SILENCE_RMS = 0.006;

export type MoodWindowSample = {
  startSec: number;
  endSec: number;
  rms: number;
  bass: number;
  lowMid: number;
  mid: number;
  treble: number;
  high: number;
  envelopeVariation: number;
  attackRate: number;
  attackSpacingMean: number;
  attackSpacingCv: number;
  attackCount: number;
  peakAttack: number;
  silent: boolean;
};

function yieldToUi(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

function windowStarts(durationSec: number): number[] {
  const win = Math.min(MOOD_WINDOW_SEC, Math.max(0, durationSec));
  if (durationSec <= 0 || win <= 0) return [];
  if (durationSec <= MOOD_WINDOW_SEC + 1e-6) return [0];
  const n = MOOD_WINDOW_MAX;
  const span = durationSec - win;
  const starts: number[] = [];
  for (let i = 0; i < n; i++) starts.push((i * span) / (n - 1));
  return starts;
}

function spectrumBands(
  mono: Float32Array,
  sampleRate: number,
  start: number,
  end: number,
): { bass: number; lowMid: number; mid: number; treble: number; high: number } {
  const N = 4096;
  const spec = new Float32Array(N / 2);
  let used = 0;
  const hop = Math.max(N, Math.floor((end - start) / 4) || N);
  for (let off = start; off + N <= end; off += hop) {
    const re = new Float32Array(N);
    const im = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      const han = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (N - 1));
      re[i] = (mono[off + i] ?? 0) * han;
    }
    let p = 0;
    for (let i = 0; i < N; i += 16) p += re[i] * re[i];
    if (p < 1e-8) continue;
    fft(re, im);
    for (let k = 0; k < N / 2; k++) spec[k] += Math.sqrt(re[k] * re[k] + im[k] * im[k]);
    used++;
  }
  if (used === 0 && end - start >= 64) {
    const len = Math.min(N, end - start);
    const re = new Float32Array(N);
    const im = new Float32Array(N);
    for (let i = 0; i < len; i++) {
      const han = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / Math.max(1, len - 1));
      re[i] = (mono[start + i] ?? 0) * han;
    }
    fft(re, im);
    for (let k = 0; k < N / 2; k++) spec[k] = Math.sqrt(re[k] * re[k] + im[k] * im[k]);
    used = 1;
  }
  if (used === 0) return { bass: 0.25, lowMid: 0.25, mid: 0.25, treble: 0.25, high: 0.12 };
  for (let k = 0; k < spec.length; k++) spec[k] /= used;
  const binHz = sampleRate / N;
  let bassE = 0, lowMidE = 0, midE = 0, trebleE = 0, highE = 0;
  for (let k = 1; k < spec.length; k++) {
    const f = k * binHz;
    const e = spec[k];
    if (f < 250) bassE += e;
    if (f >= 250 && f < 800) lowMidE += e;
    if (f >= 250 && f < 2500) midE += e;
    if (f >= 2500) trebleE += e;
    if (f >= 4000) highE += e;
  }
  const sum = bassE + midE + trebleE || 1;
  const lowSum = bassE + lowMidE + trebleE || 1;
  return {
    bass: bassE / sum,
    lowMid: lowMidE / lowSum,
    mid: midE / sum,
    treble: trebleE / sum,
    high: highE / sum,
  };
}

function envelopeStats(
  mono: Float32Array,
  sampleRate: number,
  start: number,
  end: number,
): {
  rms: number;
  envelopeVariation: number;
  attackRate: number;
  attackSpacingMean: number;
  attackSpacingCv: number;
  attackCount: number;
  peakAttack: number;
} {
  const hop = Math.max(64, Math.floor(sampleRate * 0.02));
  const frames = Math.max(1, Math.floor((end - start) / hop));
  const env = new Float32Array(frames);
  let sumSq = 0;
  let samples = 0;
  for (let h = 0; h < frames; h++) {
    let s = 0;
    const base = start + h * hop;
    const n = Math.min(hop, end - base);
    for (let i = 0; i < n; i++) {
      const v = mono[base + i] ?? 0;
      s += v * v;
      sumSq += v * v;
      samples++;
    }
    env[h] = Math.sqrt(s / Math.max(1, n));
  }
  const rms = Math.sqrt(sumSq / Math.max(1, samples));
  let mean = 0;
  let envMax = 1e-6;
  for (let i = 0; i < frames; i++) {
    mean += env[i];
    if (env[i] > envMax) envMax = env[i];
  }
  mean /= frames;
  let varSum = 0;
  for (let i = 0; i < frames; i++) {
    const d = env[i] - mean;
    varSum += d * d;
  }
  const envelopeVariation = mean > 1e-6 ? Math.sqrt(varSum / frames) / mean : 0;

  const noise = Math.max(MOOD_WINDOW_SILENCE_RMS, mean * 0.35);
  const onsets: number[] = [];
  let peakAttack = 0;
  for (let i = 1; i < frames; i++) {
    const rise = env[i] - env[i - 1];
    if (rise > peakAttack) peakAttack = rise;
    const sharp = env[i] > env[i - 1] * 1.45 && env[i] > noise * 1.8 && rise > envMax * 0.12;
    if (sharp) {
      const t = (start + i * hop) / sampleRate;
      if (onsets.length === 0 || t - onsets[onsets.length - 1] >= 0.08) onsets.push(t);
    }
  }
  const durationSec = Math.max(0.001, (end - start) / sampleRate);
  const attackCount = onsets.length;
  const attackRate = attackCount / durationSec;
  const spacings: number[] = [];
  for (let i = 1; i < onsets.length; i++) spacings.push(onsets[i] - onsets[i - 1]);
  let attackSpacingMean = 0;
  let attackSpacingCv = 1;
  if (spacings.length > 0) {
    attackSpacingMean = spacings.reduce((a, b) => a + b, 0) / spacings.length;
    if (spacings.length >= 2 && attackSpacingMean > 1e-4) {
      let sVar = 0;
      for (const g of spacings) {
        const d = g - attackSpacingMean;
        sVar += d * d;
      }
      attackSpacingCv = Math.sqrt(sVar / spacings.length) / attackSpacingMean;
    } else {
      attackSpacingCv = spacings.length === 1 ? 0.5 : 1;
    }
  }
  return {
    rms,
    envelopeVariation,
    attackRate,
    attackSpacingMean,
    attackSpacingCv,
    attackCount,
    peakAttack: envMax > 0 ? peakAttack / envMax : 0,
  };
}

export function analyzeMoodWindow(
  mono: Float32Array,
  sampleRate: number,
  startSec: number,
  endSec: number,
): MoodWindowSample {
  const start = Math.max(0, Math.floor(startSec * sampleRate));
  const end = Math.min(mono.length, Math.ceil(endSec * sampleRate));
  const env = envelopeStats(mono, sampleRate, start, end);
  const bands = spectrumBands(mono, sampleRate, start, end);
  const silent = env.rms < MOOD_WINDOW_SILENCE_RMS;
  return {
    startSec: start / sampleRate,
    endSec: end / sampleRate,
    ...bands,
    ...env,
    silent,
  };
}

/** Up to 12 evenly spaced windows, skipping silence. Works on decoded mono samples. */
export function sampleMoodWindowsFromMono(mono: Float32Array, sampleRate: number): MoodWindowSample[] {
  const durationSec = mono.length / sampleRate;
  const win = Math.min(MOOD_WINDOW_SEC, durationSec);
  const out: MoodWindowSample[] = [];
  for (const start of windowStarts(durationSec)) {
    const sample = analyzeMoodWindow(mono, sampleRate, start, start + win);
    if (!sample.silent) out.push(sample);
  }
  return out;
}

export async function sampleMoodWindowsFromMonoAsync(
  mono: Float32Array,
  sampleRate: number,
): Promise<MoodWindowSample[]> {
  const durationSec = mono.length / sampleRate;
  const win = Math.min(MOOD_WINDOW_SEC, durationSec);
  const out: MoodWindowSample[] = [];
  for (const start of windowStarts(durationSec)) {
    const sample = analyzeMoodWindow(mono, sampleRate, start, start + win);
    if (!sample.silent) out.push(sample);
    await yieldToUi();
  }
  return out;
}

export function sampleMoodWindows(audio: AudioBuffer): MoodWindowSample[] {
  return sampleMoodWindowsFromMono(toMono(audio), audio.sampleRate);
}

export async function sampleMoodWindowsAsync(audio: AudioBuffer): Promise<MoodWindowSample[]> {
  return sampleMoodWindowsFromMonoAsync(toMono(audio), audio.sampleRate);
}

export async function analyzeFile(file: File, preDecoded?: AudioBuffer | null): Promise<AudioFeatures | null> {
  const audio = preDecoded ?? (await decode(file));
  if (!audio) return null;
  return analyzeBuffer(audio);
}

export function analyzeBuffer(
  audio: AudioBuffer,
  opts: { tempo?: TempoEstimate | null } = {},
): AudioFeatures {
  const sr = audio.sampleRate;
  const mono = toMono(audio);
  const len = mono.length;

  // ---- Time-domain stats ----
  let sumSq = 0;
  let peak = 0;
  let zc = 0;
  let prev = 0;
  const stride = 32;
  for (let i = 0; i < len; i += stride) {
    const v = mono[i];
    sumSq += v * v;
    const av = v < 0 ? -v : v;
    if (av > peak) peak = av;
    if ((v >= 0) !== (prev >= 0)) zc++;
    prev = v;
  }
  const samples = Math.max(1, Math.floor(len / stride));
  const rms = Math.min(1, Math.sqrt(sumSq / samples) * 1.6);
  const peakLevel = clamp01(peak);
  const dynamicRange = clamp01(peakLevel - rms);
  const zeroCrossingRate = clamp01(zc / samples * 2);

  // ---- Envelope (RMS over ~50ms hops) for transients/rhythm ----
  const hop = Math.max(256, Math.floor(sr * 0.05));
  const envCount = Math.floor(len / hop);
  const env = new Float32Array(envCount);
  for (let h = 0; h < envCount; h++) {
    let s = 0;
    const base = h * hop;
    for (let i = 0; i < hop; i += 4) {
      const v = mono[base + i];
      s += v * v;
    }
    env[h] = Math.sqrt(s / Math.max(1, hop / 4));
  }
  // transients: avg positive delta normalized
  let dSum = 0;
  let dCount = 0;
  let envMax = 1e-6;
  for (let i = 1; i < envCount; i++) {
    if (env[i] > envMax) envMax = env[i];
    const d = env[i] - env[i - 1];
    if (d > 0) { dSum += d; dCount++; }
  }
  const transientIntensity = clamp01((dSum / Math.max(1, dCount)) / envMax * 4);

  // rhythm: autocorrelation peak in 0.25s..2s lag range
  let rhythmIntensity = 0;
  let estimatedTempo: number | null = null;
  if (envCount > 20) {
    const minLag = Math.max(2, Math.floor(0.25 / 0.05));
    const maxLag = Math.min(envCount - 1, Math.floor(2.0 / 0.05));
    let mean = 0;
    for (let i = 0; i < envCount; i++) mean += env[i];
    mean /= envCount;
    let bestR = 0;
    let bestLag = 0;
    for (let lag = minLag; lag <= maxLag; lag++) {
      let num = 0, den = 0;
      for (let i = 0; i + lag < envCount; i++) {
        const a = env[i] - mean, b = env[i + lag] - mean;
        num += a * b;
        den += a * a;
      }
      const r = den > 0 ? num / den : 0;
      if (r > bestR) { bestR = r; bestLag = lag; }
    }
    rhythmIntensity = clamp01(bestR);
    void bestLag;
  }
  // Tempo comes from onset timing across the track, never from loudness.
  const tempo = "tempo" in opts ? opts.tempo : estimateTempo(mono, sr);
  if (tempo?.reliable) estimatedTempo = Math.round(tempo.bpm);

  // ---- Frequency-domain: sample active windows across the whole recording ----
  const N = 4096;
  const spec = new Float32Array(N / 2);
  let used = 0;
  const maxStart = Math.max(0, len - N);
  const possibleWindows = Math.max(1, Math.floor(len / N) || 1);
  const numWindows = Math.min(16, possibleWindows);
  for (let w = 0; w < numWindows; w++) {
    const off =
      numWindows === 1 || maxStart === 0
        ? 0
        : Math.round((w * maxStart) / (numWindows - 1));
    const re = new Float32Array(N), im = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      const han = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (N - 1));
      re[i] = (mono[off + i] ?? 0) * han;
    }
    let p = 0; for (let i = 0; i < N; i += 16) p += re[i] * re[i];
    if (p < 1e-5) continue;
    fft(re, im);
    for (let k = 0; k < N / 2; k++) spec[k] += Math.sqrt(re[k] * re[k] + im[k] * im[k]);
    used++;
  }
  const durationForBalance = len / sr;
  const frequencyBalanceRepresentative = used >= 3 && durationForBalance >= 2;

  let brightness = 0.4;
  let bands: AudioBands = { bass: 0.33, mid: 0.34, treble: 0.33 };
  let lowEndDensity = 0, midrangeDensity = 0, highFrequencySparkle = 0;
  if (used > 0) {
    for (let k = 0; k < spec.length; k++) spec[k] /= used;
    const binHz = sr / N;
    let totalE = 0, centroidNum = 0;
    let bassE = 0, midE = 0, trebleE = 0;
    let bassBins = 0, midBins = 0, trebleBins = 0;
    let specMax = 1e-6;
    for (let k = 1; k < spec.length; k++) {
      if (spec[k] > specMax) specMax = spec[k];
      const f = k * binHz;
      const e = spec[k];
      totalE += e;
      centroidNum += f * e;
      if (f < 250) { bassE += e; bassBins++; }
      else if (f < 2500) { midE += e; midBins++; }
      else { trebleE += e; trebleBins++; }
    }
    const centroid = totalE > 0 ? centroidNum / totalE : 1000;
    brightness = Math.min(1, centroid / (sr / 4));
    const bandSum = bassE + midE + trebleE || 1;
    bands = { bass: bassE / bandSum, mid: midE / bandSum, treble: trebleE / bandSum };
    lowEndDensity = clamp01((bassE / Math.max(1, bassBins)) / specMax * 2);
    midrangeDensity = clamp01((midE / Math.max(1, midBins)) / specMax * 2);
    highFrequencySparkle = clamp01((trebleE / Math.max(1, trebleBins)) / specMax * 2);
  }

  const energy = Math.max(15, Math.min(99, Math.round(
    rms * 50 + brightness * 25 + bands.treble * 15 + transientIntensity * 10,
  )));

  // composite scores
  const densityScore = clamp01(
    lowEndDensity * 0.35 + midrangeDensity * 0.45 + highFrequencySparkle * 0.2 + rms * 0.15,
  );
  const warmthScore = clamp01(bands.mid * 1.1 + (1 - brightness) * 0.4 - bands.treble * 0.3);
  const darknessScore = clamp01((1 - brightness) * 0.7 + (1 - rms) * 0.3 + bands.bass * 0.2);
  const softnessScore = clamp01(1 - transientIntensity * 0.7 - rms * 0.3);
  const aggressionScore = clamp01(transientIntensity * 0.6 + rms * 0.3 + bands.bass * 0.2);

  return {
    rms, brightness, bands, energy, durationSec: audio.duration,
    loudness: rms,
    peakLevel,
    dynamicRange,
    bassEnergy: bands.bass,
    midEnergy: bands.mid,
    trebleEnergy: bands.treble,
    lowEndDensity,
    midrangeDensity,
    highFrequencySparkle,
    transientIntensity,
    rhythmIntensity,
    zeroCrossingRate,
    estimatedTempo,
    frequencyBalanceRepresentative,
    densityScore,
    energyScore: energy,
    warmthScore,
    darknessScore,
    softnessScore,
    aggressionScore,
  };
}
