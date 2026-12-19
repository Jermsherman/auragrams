// Shared live-audio analysis. Bands are defined in Hz and mapped onto the
// analyser's bins with the context's real sample rate, so "bass" means the
// same frequencies on a 44.1 kHz and a 48 kHz device.

import { subscribeFrame } from "./rafTicker";

export const BAND_HZ = { bassLow: 20, bassHigh: 200, midHigh: 4000 } as const;

export type AudioMetrics = {
  waveform: Uint8Array<ArrayBuffer>; // time-domain (0..255, center 128)
  frequency: Uint8Array<ArrayBuffer>; // freq-domain
  volume: number; // 0..1 RMS
  bass: number; // 0..1, 20–200 Hz
  mid: number; // 0..1, 200 Hz–4 kHz
  treble: number; // 0..1, 4 kHz and up
  transient: number; // 0..1 bright attack, decays
  peak: number; // 0..1 waveform peak-to-peak
  ready: boolean;
  /** Sample rate of the analyser that filled this, 0 until ready. */
  sampleRate: number;
};

/** Half-open bin range [lo, hi). */
export type BinRange = { lo: number; hi: number };
export type BandRanges = { bass: BinRange; mid: BinRange; high: BinRange };

export function createAudioMetrics(): AudioMetrics {
  return {
    waveform: new Uint8Array(0),
    frequency: new Uint8Array(0),
    volume: 0,
    bass: 0,
    mid: 0,
    treble: 0,
    transient: 0,
    peak: 0,
    ready: false,
    sampleRate: 0,
  };
}

export function binToHz(bin: number, sampleRate: number, binCount: number): number {
  return (bin * sampleRate) / 2 / binCount;
}

/** Map the Hz bands onto analyser bins. Bin 0 (DC) is never included. */
export function bandBinRanges(sampleRate: number, binCount: number): BandRanges {
  const hzPerBin = sampleRate / 2 / binCount;
  const at = (hz: number) => Math.min(binCount, Math.max(1, Math.ceil(hz / hzPerBin)));
  const bassLo = at(BAND_HZ.bassLow);
  const bassHi = Math.min(binCount, Math.max(bassLo + 1, at(BAND_HZ.bassHigh)));
  const midHi = Math.min(binCount, Math.max(bassHi, at(BAND_HZ.midHigh)));
  return {
    bass: { lo: bassLo, hi: bassHi },
    mid: { lo: bassHi, hi: midHi },
    high: { lo: midHi, hi: binCount },
  };
}

/**
 * Level of one band: mostly its RMS, plus a share of its loudest bin, so a
 * single narrow tone (a sub, a whistle) is not averaged away by a wide band.
 */
function level(freq: ArrayLike<number>, r: BinRange): number {
  const hi = Math.min(r.hi, freq.length);
  const count = hi - r.lo;
  if (count <= 0) return 0;
  let sumSq = 0;
  let max = 0;
  for (let i = r.lo; i < hi; i++) {
    const v = freq[i] ?? 0;
    sumSq += v * v;
    if (v > max) max = v;
  }
  return (0.78 * Math.sqrt(sumSq / count) + 0.22 * max) / 255;
}

/** Level 0..1 in each Hz band of byte frequency data. */
export function bandLevels(freq: ArrayLike<number>, ranges: BandRanges) {
  return { bass: level(freq, ranges.bass), mid: level(freq, ranges.mid), high: level(freq, ranges.high) };
}

/** Analyser settings shared by every player: no built-in smearing, real headroom. */
export function configureAnalyser(analyser: AnalyserNode) {
  analyser.fftSize = 2048;
  analyser.smoothingTimeConstant = 0;
  analyser.maxDecibels = -10;
}

export type MetricsState = { prev: Float32Array | null; fluxAvg: number };
export const createMetricsState = (): MetricsState => ({ prev: null, fluxAvg: 0 });

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const settle = (v: number) => (v < 0.002 ? 0 : v);
const FRAME_MS = 1000 / 60;

/**
 * Advance the smoothed metrics by `dtMs` of real time. Fast attack, slower
 * release; with silent input every value falls back to exactly 0. Rates are
 * written per 60 fps frame and rescaled, so a 120 Hz or a throttled display
 * settles in the same wall-clock time.
 */
export function updateAudioMetrics(
  m: AudioMetrics,
  wave: ArrayLike<number>,
  freq: ArrayLike<number>,
  ranges: BandRanges,
  state: MetricsState,
  dtMs: number = FRAME_MS,
) {
  const frames = Math.min(6, Math.max(0.25, dtMs / FRAME_MS));
  /** A per-60fps-frame smoothing factor, rescaled to this frame's length. */
  const k = (perFrame: number) => 1 - Math.pow(1 - perFrame, frames);
  let min = 255;
  let max = 0;
  let sumSq = 0;
  let count = 0;
  for (let i = 0; i < wave.length; i += 4) {
    const v = wave[i];
    if (v < min) min = v;
    if (v > max) max = v;
    const c = (v - 128) / 128;
    sumSq += c * c;
    count++;
  }
  const peak = count ? (max - min) / 255 : 0;
  const rms = Math.sqrt(sumSq / Math.max(1, count));
  const { bass, mid, high } = bandLevels(freq, ranges);

  m.peak = settle(lerp(m.peak, peak, k(peak > m.peak ? 0.5 : 0.16)));
  m.volume = settle(lerp(m.volume, rms, k(rms > m.volume ? 0.45 : 0.16)));
  m.bass = settle(lerp(m.bass, bass, k(bass > m.bass ? 0.5 : 0.12)));
  m.mid = settle(lerp(m.mid, mid, k(mid > m.mid ? 0.35 : 0.12)));
  m.treble = settle(lerp(m.treble, high, k(high > m.treble ? 0.6 : 0.2)));

  // Bright attacks: sudden new energy above the bass band.
  const from = ranges.mid.lo;
  const n = freq.length;
  let flux = 0;
  if (n > from) {
    if (!state.prev || state.prev.length !== n) {
      state.prev = new Float32Array(n);
      for (let i = 0; i < n; i++) state.prev[i] = freq[i];
    } else {
      let s = 0;
      for (let i = from; i < n; i++) {
        const d = freq[i] - state.prev[i];
        if (d > 0) s += d;
        state.prev[i] = freq[i];
      }
      flux = s / ((n - from) * 255);
    }
  }
  const burst = Math.min(1, Math.max(0, flux - state.fluxAvg * 1.5 - 0.004) * 14);
  state.fluxAvg = lerp(state.fluxAvg, flux, k(0.06));
  m.transient = settle(Math.max(m.transient * Math.pow(0.85, frames), burst));
}

/**
 * Feed an AudioMetrics object from an analyser on the shared frame clock.
 * While `isActive()` is false the analyser is not read and the metrics decay
 * to neutral. Returns a stop function.
 */
export function startMetricsLoop(
  analyser: AnalyserNode,
  metrics: AudioMetrics,
  isActive: () => boolean,
): () => void {
  const wave = new Uint8Array(analyser.fftSize);
  const freq = new Uint8Array(analyser.frequencyBinCount);
  const sampleRate = analyser.context.sampleRate;
  const ranges = bandBinRanges(sampleRate, freq.length);
  const state = createMetricsState();
  metrics.waveform = wave;
  metrics.frequency = freq;
  metrics.sampleRate = sampleRate;
  metrics.ready = true;
  let last = 0;
  return subscribeFrame((now) => {
    const dt = last ? now - last : FRAME_MS;
    last = now;
    if (isActive()) {
      analyser.getByteTimeDomainData(wave);
      analyser.getByteFrequencyData(freq);
    } else {
      wave.fill(128);
      freq.fill(0);
    }
    updateAudioMetrics(metrics, wave, freq, ranges, state, dt);
  });
}
