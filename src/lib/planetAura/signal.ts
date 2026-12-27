import {
  bandBinRanges,
  bandLevels,
  createAudioMetrics,
  createMetricsState,
  updateAudioMetrics,
  type AudioMetrics,
  type BandRanges,
  type MetricsState,
} from "@/lib/audioBands";

export const RING_SAMPLES = 96;

export type PlanetSignals = {
  bass: number;
  mids: number;
  highs: number;
  attack: number;
  live: boolean;
  waveform: Float32Array;
};

export function createPlanetSignals(): PlanetSignals {
  return {
    bass: 0,
    mids: 0,
    highs: 0,
    attack: 0,
    live: false,
    waveform: new Float32Array(RING_SAMPLES),
  };
}

export function idleWaveform(seed: number, time: number, out: Float32Array) {
  for (let i = 0; i < out.length; i++) {
    const a = (i / out.length) * Math.PI * 2;
    out[i] =
      0.18 +
      0.1 * Math.sin(a * 3 + seed * 0.01 + time * 0.4) +
      0.06 * Math.sin(a * 7 - time * 0.25);
  }
}

export function waveformFromTimeDomain(wave: ArrayLike<number>, out: Float32Array) {
  const n = wave.length;
  if (!n) {
    out.fill(0.12);
    return;
  }
  for (let i = 0; i < out.length; i++) {
    const idx = Math.floor((i / out.length) * n);
    out[i] = Math.min(1, Math.abs((wave[idx] ?? 128) - 128) / 128);
  }
}

export type LiveSignalState = {
  metrics: AudioMetrics;
  metricsState: MetricsState;
  wave: Uint8Array<ArrayBuffer>;
  freq: Uint8Array<ArrayBuffer>;
  ranges: BandRanges | null;
  last: number;
};

export function createLiveSignalState(): LiveSignalState {
  return {
    metrics: createAudioMetrics(),
    metricsState: createMetricsState(),
    wave: new Uint8Array(0),
    freq: new Uint8Array(0),
    ranges: null,
    last: 0,
  };
}

/** Map analyser bass / mids / highs / attacks onto the sphere. No vocal split. */
export function readLiveSignals(
  analyser: AnalyserNode,
  state: LiveSignalState,
  out: PlanetSignals,
  now: number,
): PlanetSignals {
  if (state.wave.length !== analyser.fftSize) {
    state.wave = new Uint8Array(analyser.fftSize);
    state.freq = new Uint8Array(analyser.frequencyBinCount);
    state.ranges = bandBinRanges(analyser.context.sampleRate, state.freq.length);
  }
  analyser.getByteTimeDomainData(state.wave);
  analyser.getByteFrequencyData(state.freq);
  const dt = state.last ? now - state.last : 1000 / 60;
  state.last = now;
  updateAudioMetrics(state.metrics, state.wave, state.freq, state.ranges!, state.metricsState, dt);
  const bands = bandLevels(state.freq, state.ranges!);
  out.bass = state.metrics.bass || bands.bass;
  out.mids = state.metrics.mid || bands.mid;
  out.highs = state.metrics.treble || bands.high;
  out.attack = state.metrics.transient;
  out.live = true;
  waveformFromTimeDomain(state.wave, out.waveform);
  return out;
}

export function applyReactions(
  signals: PlanetSignals,
  react: { bass: number; mids: number; highs: number; attacks: number },
): PlanetSignals {
  return {
    bass: signals.bass * react.bass,
    mids: signals.mids * react.mids,
    highs: signals.highs * react.highs,
    attack: signals.attack * react.attacks,
    live: signals.live,
    waveform: signals.waveform,
  };
}
