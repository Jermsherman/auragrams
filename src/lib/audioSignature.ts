// Audio-derived identity for an uploaded track. Pure functions over decoded
// samples — no Web Audio, no filename, no metadata, no storage ids — so the
// same audio always produces the same signature, serial, seed and readings.

/** Every upload is decoded at this rate so readings match across devices. */
export const ANALYSIS_SAMPLE_RATE = 44100;
export const LEVEL_BUCKETS = 240;
/** Below this the tempo is not shown or stored — never a guess. */
export const TEMPO_MIN_CONFIDENCE = 0.22;
/** Below this a detected key is treated as unknown. */
export const KEY_MIN_CONFIDENCE = 0.15;

export type AudioIdentity = {
  v: 1;
  /** 16 hex chars derived from the audio itself. */
  signature: string;
  serial: string;
  /** uint32 derived from the signature; drives colour picks and motion. */
  seed: number;
  durationSec: number;
  /** Beats per minute from rhythmic onsets, or null when not reliable. */
  bpm: number | null;
  bpmConfidence: number;
  /** Whole-song loudness contour, LEVEL_BUCKETS values 0..255. */
  levels: number[];
  /** Start of the strongest rise in the song, or null when there is none. */
  liftAtSec: number | null;
};

export type AudioCheck =
  | { ok: true }
  | { ok: false; reason: "silent" | "too-short"; message: string };

export type TempoEstimate = { bpm: number; confidence: number; reliable: boolean };

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

export function mixToMono(channels: ArrayLike<number>[]): Float32Array {
  const first = channels[0];
  const len = first ? first.length : 0;
  const mono = new Float32Array(len);
  const n = channels.length || 1;
  for (const data of channels) {
    for (let i = 0; i < len; i++) mono[i] += data[i] / n;
  }
  return mono;
}

export function monoFromBuffer(audio: AudioBuffer): Float32Array {
  const channels: Float32Array[] = [];
  for (let c = 0; c < audio.numberOfChannels; c++) channels.push(audio.getChannelData(c));
  return mixToMono(channels);
}

/** Reject audio an Aura cannot honestly be read from. */
export function assessAudio(mono: Float32Array, sampleRate: number): AudioCheck {
  const duration = mono.length / sampleRate;
  if (duration < 1) {
    return {
      ok: false,
      reason: "too-short",
      message: "This clip is under a second long. Choose a longer track.",
    };
  }
  const frame = Math.max(1, Math.round(sampleRate * 0.05));
  const frames = Math.floor(mono.length / frame);
  let peak = 0;
  let active = 0;
  for (let f = 0; f < frames; f++) {
    let s = 0;
    const base = f * frame;
    for (let i = 0; i < frame; i++) {
      const v = mono[base + i];
      s += v * v;
      const av = v < 0 ? -v : v;
      if (av > peak) peak = av;
    }
    if (Math.sqrt(s / frame) > 0.001) active++;
  }
  // -54 dBFS peak, or sound in under 2% of the file: nothing to read.
  if (peak < 0.002 || active / Math.max(1, frames) < 0.02) {
    return {
      ok: false,
      reason: "silent",
      message: "This file is silent, so there is no sound to read. Choose another track.",
    };
  }
  return { ok: true };
}

function fnv1a(bytes: Uint8Array, seed: number): number {
  let h = seed >>> 0;
  for (let i = 0; i < bytes.length; i++) {
    h ^= bytes[i];
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

const hex8 = (n: number) => (n >>> 0).toString(16).padStart(8, "0");

/**
 * Coarse, level-independent fingerprint: the shape of the song's loudness and
 * brightness over 32 equal slices, plus its length. Quantised so tiny decoder
 * differences do not change it.
 */
export function audioSignature(mono: Float32Array, sampleRate: number): string {
  const SEG = 32;
  const segLen = Math.max(1, Math.floor(mono.length / SEG));
  const rms = new Float64Array(SEG);
  const zcr = new Float64Array(SEG);
  let maxRms = 0;
  for (let s = 0; s < SEG; s++) {
    const base = s * segLen;
    let sum = 0;
    let crossings = 0;
    let prev = mono[base] ?? 0;
    for (let i = 0; i < segLen; i++) {
      const v = mono[base + i] ?? 0;
      sum += v * v;
      if (v >= 0 !== prev >= 0) crossings++;
      prev = v;
    }
    rms[s] = Math.sqrt(sum / segLen);
    zcr[s] = crossings / segLen;
    if (rms[s] > maxRms) maxRms = rms[s];
  }
  const bytes = new Uint8Array(2 + SEG);
  const halfSeconds = Math.round((mono.length / sampleRate) * 2);
  bytes[0] = halfSeconds & 0xff;
  bytes[1] = (halfSeconds >>> 8) & 0xff;
  for (let s = 0; s < SEG; s++) {
    const level = maxRms > 0 ? Math.round((rms[s] / maxRms) * 15) : 0;
    const bright = Math.min(15, Math.round(zcr[s] * 60));
    bytes[2 + s] = (level << 4) | bright;
  }
  return hex8(fnv1a(bytes, 2166136261)) + hex8(fnv1a(bytes, 0x9e3779b9));
}

export function serialFromSignature(signature: string): string {
  const n = parseInt(signature.slice(0, 8), 16) || 0;
  return `#${String(n % 1000000).padStart(6, "0")}`;
}

export function seedFromSignature(signature: string): number {
  return (parseInt(signature.slice(8, 16), 16) || 0) >>> 0;
}

/**
 * Tempo from rhythmic onsets across the whole track. Loudness is normalised
 * away first, so the same song mastered quieter reads the same tempo.
 */
export function estimateTempo(mono: Float32Array, sampleRate: number): TempoEstimate | null {
  const hop = Math.max(1, Math.round(sampleRate / 200));
  const fps = sampleRate / hop;
  const frames = Math.floor(mono.length / hop);
  if (frames < fps * 6) return null;

  const full = new Float32Array(frames);
  const low = new Float32Array(frames);
  const a = 1 - Math.exp((-2 * Math.PI * 150) / sampleRate);
  let lp = 0;
  let maxFull = 0;
  let maxLow = 0;
  for (let f = 0; f < frames; f++) {
    const base = f * hop;
    let s = 0;
    let sl = 0;
    for (let i = 0; i < hop; i++) {
      const x = mono[base + i];
      lp += a * (x - lp);
      s += x * x;
      sl += lp * lp;
    }
    full[f] = s;
    low[f] = sl;
    if (s > maxFull) maxFull = s;
    if (sl > maxLow) maxLow = sl;
  }
  if (maxFull <= 1e-12) return null;

  // Trailing 30 ms mean: a sustained tone's power ripples from frame to frame
  // (the hop is not a whole number of its cycles), and that ripple must not
  // read as a beat.
  const span = Math.max(2, Math.round(fps * 0.03));
  for (const e of [full, low]) {
    for (let i = frames - 1; i >= 0; i--) {
      let s = 0;
      for (let j = 0; j < span; j++) s += e[Math.max(0, i - j)] ?? 0;
      e[i] = s / span;
    }
  }

  // Onset strength: rises in compressed energy, full mix plus low end.
  const raw = new Float32Array(frames);
  const comp = (e: number, max: number) => (max > 0 ? Math.log1p((200 * e) / max) : 0);
  let prevF = comp(full[0], maxFull);
  let prevL = comp(low[0], maxLow);
  for (let f = 1; f < frames; f++) {
    const cf = comp(full[f], maxFull);
    const cl = comp(low[f], maxLow);
    raw[f] = Math.max(0, cf - prevF - 0.08) + Math.max(0, cl - prevL - 0.08);
    prevF = cf;
    prevL = cl;
  }
  const onset = new Float32Array(frames);
  let mean = 0;
  for (let f = 0; f < frames; f++) {
    const v = 0.25 * (raw[f - 1] ?? 0) + 0.5 * raw[f] + 0.25 * (raw[f + 1] ?? 0);
    onset[f] = v;
    mean += v;
  }
  mean /= frames;
  let r0 = 0;
  for (let f = 0; f < frames; f++) {
    onset[f] -= mean;
    r0 += onset[f] * onset[f];
  }
  if (r0 <= 1e-9) return null;

  // Enough distinct hits to call it a rhythm at all.
  const sigma = Math.sqrt(r0 / frames);
  let hits = 0;
  for (let f = 1; f < frames - 1; f++) {
    if (onset[f] > 2 * sigma && onset[f] >= onset[f - 1] && onset[f] > onset[f + 1]) hits++;
  }
  if (hits < 8) return null;

  const memo = new Map<number, number>();
  const acf = (lag: number): number => {
    if (lag <= 0 || lag >= frames - 1) return 0;
    const hit = memo.get(lag);
    if (hit !== undefined) return hit;
    let s = 0;
    const n = frames - lag;
    for (let i = 0; i < n; i++) s += onset[i] * onset[i + lag];
    const v = (s / r0) * (frames / n);
    memo.set(lag, v);
    return v;
  };
  const acfAt = (lag: number): number => {
    const i = Math.floor(lag);
    const t = lag - i;
    return t === 0 ? acf(i) : acf(i) * (1 - t) + acf(i + 1) * t;
  };
  const WEIGHTS = [1, 0.8, 0.6, 0.5];
  const comb = (period: number): number => {
    let s = 0;
    let w = 0;
    for (let k = 0; k < WEIGHTS.length; k++) {
      const lag = period * (k + 1);
      if (lag >= frames / 2) break;
      s += WEIGHTS[k] * acfAt(lag);
      w += WEIGHTS[k];
    }
    return w > 0 ? s / w : 0;
  };

  const lagMin = Math.floor((fps * 60) / 200);
  const lagMax = Math.ceil((fps * 60) / 60);
  let bestLag = 0;
  let bestScore = -Infinity;
  for (let lag = lagMin; lag <= lagMax; lag++) {
    const bpm = (60 * fps) / lag;
    // Prefer the octave people tap along to, centred on 120.
    const octaves = Math.log2(bpm / 120) / 0.8;
    const score = comb(lag) * Math.exp(-0.5 * octaves * octaves);
    if (score > bestScore) {
      bestScore = score;
      bestLag = lag;
    }
  }
  if (bestLag === 0) return null;

  let bestPeriod = bestLag;
  let bestComb = comb(bestLag);
  for (let p = bestLag - 1; p <= bestLag + 1; p += 0.05) {
    const c = comb(p);
    if (c > bestComb) {
      bestComb = c;
      bestPeriod = p;
    }
  }
  const confidence = clamp01(bestComb);
  return {
    bpm: (60 * fps) / bestPeriod,
    confidence,
    reliable: confidence >= TEMPO_MIN_CONFIDENCE,
  };
}

/** Whole-song loudness contour for the waveform: values 0..255. */
export function computeLevels(mono: Float32Array, buckets = LEVEL_BUCKETS): number[] {
  const out = new Array<number>(buckets).fill(0);
  const size = mono.length / buckets;
  if (size < 1) return out;
  const rms = new Float64Array(buckets);
  let max = 0;
  for (let b = 0; b < buckets; b++) {
    const from = Math.floor(b * size);
    const to = Math.max(from + 1, Math.floor((b + 1) * size));
    let s = 0;
    for (let i = from; i < to; i++) s += mono[i] * mono[i];
    rms[b] = Math.sqrt(s / (to - from));
    if (rms[b] > max) max = rms[b];
  }
  if (max <= 0) return out;
  for (let b = 0; b < buckets; b++) out[b] = Math.round(Math.pow(rms[b] / max, 0.6) * 255);
  return out;
}

/**
 * The moment the song rises most: the largest jump in loudness between the
 * six seconds before and the six seconds after. Null when the song is too
 * short or too even for that to mean anything.
 */
export function findLift(levels: number[], durationSec: number): number | null {
  return findLiftDetail(levels, durationSec)?.atSec ?? null;
}

/**
 * The lift, how large it is, and the largest other rise elsewhere in the
 * song (`rival`), so callers can tell a clear lift from one of several.
 */
export function findLiftDetail(
  levels: number[],
  durationSec: number,
): { atSec: number; gain: number; rival: number } | null {
  const n = levels.length;
  if (n < 16 || durationSec < 30) return null;
  const w = Math.max(2, Math.round((6 / durationSec) * n));
  if (n < w * 2 + 2) return null;
  const prefix = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) prefix[i + 1] = prefix[i] + levels[i] / 255;
  const avg = (from: number, to: number) => (prefix[to] - prefix[from]) / (to - from);
  const gainAt = (i: number): number => {
    if ((i / n) * durationSec < 5) return 0;
    const after = avg(i, i + w);
    return after >= 0.5 ? after - avg(i - w, i) : 0;
  };
  let best = -1;
  let bestGain = 0;
  for (let i = w; i <= n - w; i++) {
    const gain = gainAt(i);
    if (gain > bestGain) {
      bestGain = gain;
      best = i;
    }
  }
  if (best < 0 || bestGain < 0.18) return null;
  let rival = 0;
  for (let i = w; i <= n - w; i++) {
    if (Math.abs(i - best) >= 2 * w) rival = Math.max(rival, gainAt(i));
  }
  return { atSec: Math.round((best / n) * durationSec * 10) / 10, gain: bestGain, rival };
}

export function buildAudioIdentity(
  mono: Float32Array,
  sampleRate: number,
  /** A tempo already estimated from these samples, to avoid a second pass. */
  knownTempo?: TempoEstimate | null,
): AudioIdentity {
  const signature = audioSignature(mono, sampleRate);
  const durationSec = Math.round((mono.length / sampleRate) * 100) / 100;
  const tempo = knownTempo !== undefined ? knownTempo : estimateTempo(mono, sampleRate);
  const levels = computeLevels(mono);
  return {
    v: 1,
    signature,
    serial: serialFromSignature(signature),
    seed: seedFromSignature(signature),
    durationSec,
    bpm: tempo?.reliable ? Math.round(tempo.bpm * 10) / 10 : null,
    bpmConfidence: Math.round((tempo?.confidence ?? 0) * 100) / 100,
    levels,
    liftAtSec: findLift(levels, durationSec),
  };
}

/** Validate an identity read back from storage. */
export function isAudioIdentity(x: unknown): x is AudioIdentity {
  if (!x || typeof x !== "object") return false;
  const o = x as Record<string, unknown>;
  return (
    o.v === 1 &&
    typeof o.signature === "string" &&
    /^[0-9a-f]{16}$/.test(o.signature) &&
    typeof o.seed === "number" &&
    typeof o.durationSec === "number" &&
    (o.bpm === null || typeof o.bpm === "number") &&
    Array.isArray(o.levels) &&
    (o.liftAtSec === null || typeof o.liftAtSec === "number")
  );
}

export function tempoBandFromBpm(bpm: number): "Slow" | "Mid" | "Fast" {
  if (bpm < 90) return "Slow";
  if (bpm < 126) return "Mid";
  return "Fast";
}
