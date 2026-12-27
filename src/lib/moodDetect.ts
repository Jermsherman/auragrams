// Mood suggestion.
// Legacy path: weighted, seeded picker over the full MOODS pool (feature-flag fallback).
// Shape an Aura path: evidence-based candidates from multi-window sound cues.

import { MOODS } from "./aura";
import type { AudioFeatures, MoodWindowSample } from "./audioFeatures";
import { sampleMoodWindowsFromMono } from "./audioFeatures";
import type { KeyDetection } from "./keyDetect";

export const SHAPE_DETECTOR_VERSION = "shape-aura-v1";

export type MoodReasonCode =
  | "warm.low_mids_soft_highs"
  | "dark.bass_muted_highs"
  | "gentle.few_attacks_smooth"
  | "hypnotic.stable_pulse"
  | "restless.uneven_onsets"
  | "electric.bright_crisp_attacks";

export type MoodCandidate = {
  moodId: string;
  reasonCode: MoodReasonCode;
  startSec: number;
  endSec: number;
  support: number;
  detectorVersion: string;
};

export const PILOT_MOOD_IDS = ["Warm", "Dark", "Gentle", "Hypnotic", "Restless", "Electric"] as const;
export type PilotMoodId = (typeof PILOT_MOOD_IDS)[number];

export const PILOT_REASONS: Record<PilotMoodId, { code: MoodReasonCode; text: string }> = {
  Warm: { code: "warm.low_mids_soft_highs", text: "Low mids come forward and the highs soften." },
  Dark: { code: "dark.bass_muted_highs", text: "The low end fills this section. The top stays muted." },
  Gentle: { code: "gentle.few_attacks_smooth", text: "The sound rises softly, with few sharp hits." },
  Hypnotic: { code: "hypnotic.stable_pulse", text: "The same pulse keeps coming back." },
  Restless: { code: "restless.uneven_onsets", text: "Quick hits bunch together and pull apart." },
  Electric: { code: "electric.bright_crisp_attacks", text: "Bright, sharp hits cut through here." },
};

export function reasonTextFor(code: string, moodId?: string): string {
  if (moodId && moodId in PILOT_REASONS) return PILOT_REASONS[moodId as PilotMoodId].text;
  for (const entry of Object.values(PILOT_REASONS)) {
    if (entry.code === code) return entry.text;
  }
  return "This part of the sound stands out.";
}

type CueVote = { moodId: PilotMoodId; strength: number };

function voteWarm(w: MoodWindowSample, strict: boolean): number {
  const lowMids = w.lowMid >= (strict ? 0.34 : 0.28) && w.lowMid > w.bass * 0.72;
  const softHighs = w.treble <= (strict ? 0.2 : 0.26) && w.high <= (strict ? 0.14 : 0.18);
  if (!lowMids || !softHighs) return 0;
  return w.lowMid * (1 - w.treble);
}

function voteDark(w: MoodWindowSample, strict: boolean): number {
  const bassHeavy = w.bass > w.mid && w.bass >= (strict ? 0.42 : 0.36);
  const mutedTop = w.treble <= (strict ? 0.16 : 0.22) && w.high <= (strict ? 0.12 : 0.16);
  if (!bassHeavy || !mutedTop) return 0;
  return w.bass * (1 - w.treble);
}

function voteGentle(w: MoodWindowSample, strict: boolean): number {
  const fewHits = w.attackRate <= (strict ? 0.55 : 0.85) && w.peakAttack <= (strict ? 0.28 : 0.38);
  const smooth = w.envelopeVariation <= (strict ? 0.42 : 0.55) && w.rms >= 0.008;
  if (!fewHits || !smooth) return 0;
  return (1 - Math.min(1, w.attackRate)) * (1 - Math.min(1, w.envelopeVariation));
}

function voteHypnotic(w: MoodWindowSample, strict: boolean): number {
  const cycles = w.attackCount >= (strict ? 5 : 4);
  const stable = w.attackSpacingCv <= (strict ? 0.18 : 0.26) && w.attackSpacingMean >= 0.12 && w.attackSpacingMean <= 1.6;
  const repeated = w.attackRate >= 0.7 && w.attackRate <= 6;
  if (!cycles || !stable || !repeated) return 0;
  return (1 - w.attackSpacingCv) * Math.min(1, w.attackCount / 8);
}

function voteRestless(w: MoodWindowSample, strict: boolean): number {
  const frequent = w.attackRate >= (strict ? 2.4 : 1.8) && w.attackCount >= 6;
  const uneven = w.attackSpacingCv >= (strict ? 0.38 : 0.3);
  const sustained = w.rms >= 0.01 && w.envelopeVariation >= 0.18;
  if (!frequent || !uneven || !sustained) return 0;
  return Math.min(1, w.attackRate / 6) * Math.min(1, w.attackSpacingCv);
}

function voteElectric(w: MoodWindowSample, strict: boolean): number {
  const bright = w.treble >= (strict ? 0.3 : 0.24) || w.high >= (strict ? 0.18 : 0.14);
  const crisp = w.attackRate >= (strict ? 2.0 : 1.5) && w.peakAttack >= (strict ? 0.22 : 0.16);
  if (!bright || !crisp) return 0;
  return Math.min(1, w.treble + w.high) * Math.min(1, w.attackRate / 5);
}

const VOTERS: Record<PilotMoodId, (w: MoodWindowSample, strict: boolean) => number> = {
  Warm: voteWarm,
  Dark: voteDark,
  Gentle: voteGentle,
  Hypnotic: voteHypnotic,
  Restless: voteRestless,
  Electric: voteElectric,
};

function votesForWindow(w: MoodWindowSample, strict: boolean): CueVote[] {
  const votes: CueVote[] = [];
  for (const moodId of PILOT_MOOD_IDS) {
    const strength = VOTERS[moodId](w, strict);
    if (strength > 0) votes.push({ moodId, strength });
  }
  return votes;
}

function overlapRatio(a: MoodWindowSample, b: { startSec: number; endSec: number }): number {
  const start = Math.max(a.startSec, b.startSec);
  const end = Math.min(a.endSec, b.endSec);
  const inter = Math.max(0, end - start);
  const span = Math.max(0.001, Math.min(a.endSec - a.startSec, b.endSec - b.startSec));
  return inter / span;
}

function clampPassage(startSec: number, endSec: number, durationSec: number): { startSec: number; endSec: number } {
  const dur = Math.max(0, durationSec);
  let start = Math.max(0, Math.min(startSec, dur));
  let end = Math.max(start, Math.min(endSec, dur));
  if (end - start > 6) end = start + 6;
  if (end > dur) {
    end = dur;
    start = Math.max(0, end - Math.min(6, dur));
  }
  return { startSec: start, endSec: end };
}

/**
 * Evidence-based suggestions. Filename, artist, recording mode, pitch, key,
 * and tempo are ignored. Returns 0–3 candidates; never fills a quota.
 */
export function suggestMoodCandidates(windows: MoodWindowSample[], durationSec: number): MoodCandidate[] {
  const active = windows.filter((w) => !w.silent);
  if (active.length === 0) return [];

  const single = active.length === 1;
  const strict = single;

  type Acc = {
    moodId: PilotMoodId;
    votes: number;
    best: MoodWindowSample;
    bestStrength: number;
    windows: MoodWindowSample[];
  };
  const acc = new Map<PilotMoodId, Acc>();

  for (const w of active) {
    for (const vote of votesForWindow(w, strict)) {
      const cur = acc.get(vote.moodId);
      if (!cur) {
        acc.set(vote.moodId, {
          moodId: vote.moodId,
          votes: 1,
          best: w,
          bestStrength: vote.strength,
          windows: [w],
        });
      } else {
        cur.votes += 1;
        cur.windows.push(w);
        if (vote.strength > cur.bestStrength) {
          cur.best = w;
          cur.bestStrength = vote.strength;
        }
      }
    }
  }

  const ranked = [...acc.values()]
    .map((row) => ({
      ...row,
      support: row.votes / active.length,
    }))
    .filter((row) => {
      if (single) return row.votes >= 1 && row.bestStrength >= 0.12;
      return row.votes >= 2 && row.support >= 0.25;
    })
    .sort((a, b) => {
      if (b.support !== a.support) return b.support - a.support;
      if (b.bestStrength !== a.bestStrength) return b.bestStrength - a.bestStrength;
      return a.moodId.localeCompare(b.moodId);
    });

  const picked: typeof ranked = [];
  for (const row of ranked) {
    if (picked.length >= (single ? 1 : 3)) break;
    const duplicate = picked.find((p) => overlapRatio(row.best, p.best) >= 0.5);
    if (duplicate) {
      const elsewhere = row.windows.some((w) => overlapRatio(w, duplicate.best) < 0.5);
      if (!elsewhere) continue;
    }
    picked.push(row);
  }

  return picked.map((row) => {
    const passage = clampPassage(row.best.startSec, row.best.endSec, durationSec);
    return {
      moodId: row.moodId,
      reasonCode: PILOT_REASONS[row.moodId].code,
      startSec: passage.startSec,
      endSec: passage.endSec,
      support: row.support,
      detectorVersion: SHAPE_DETECTOR_VERSION,
    };
  });
}

export function suggestMoodCandidatesFromMono(mono: Float32Array, sampleRate: number): MoodCandidate[] {
  const windows = sampleMoodWindowsFromMono(mono, sampleRate);
  return suggestMoodCandidates(windows, mono.length / sampleRate);
}

/** Cache helper: same windows always yield the same candidates. */
export function candidatesCacheKey(windows: MoodWindowSample[]): string {
  return windows
    .map((w) => `${w.startSec.toFixed(3)}:${w.bass.toFixed(3)}:${w.attackCount}`)
    .join("|");
}

type Axis = "energy" | "brightness" | "mode" | "density" | "texture";

// Mood profile: which slice of the spectrum each mood lives in.
// energy: 0..1 desired energy. bright: 0..1 desired brightness.
// modeBias: -1 minor / +1 major / 0 neutral. density 0..1. soft 0..1.
// axis: which slot it primarily fills.
type MoodProfile = { energy: number; bright: number; modeBias: number; density: number; soft: number; axis: Axis; tags?: string[] };

const PROF: Record<string, MoodProfile> = {
  Warm:        { energy: 0.55, bright: 0.55, modeBias: 0.6, density: 0.55, soft: 0.55, axis: "brightness" },
  Nostalgic:   { energy: 0.40, bright: 0.45, modeBias: -0.1, density: 0.45, soft: 0.7, axis: "texture" },
  Dreamy:      { energy: 0.35, bright: 0.65, modeBias: 0.2, density: 0.30, soft: 0.85, axis: "density" },
  Euphoric:    { energy: 0.92, bright: 0.85, modeBias: 0.7, density: 0.80, soft: 0.2, axis: "energy" },
  Romantic:    { energy: 0.50, bright: 0.50, modeBias: 0.0, density: 0.55, soft: 0.7, axis: "brightness" },
  Melancholy:  { energy: 0.25, bright: 0.30, modeBias: -0.9, density: 0.35, soft: 0.7, axis: "mode" },
  Dark:        { energy: 0.55, bright: 0.20, modeBias: -0.7, density: 0.75, soft: 0.2, axis: "brightness" },
  Cinematic:   { energy: 0.70, bright: 0.40, modeBias: -0.3, density: 0.85, soft: 0.3, axis: "density" },
  Coastal:     { energy: 0.50, bright: 0.65, modeBias: 0.4, density: 0.45, soft: 0.7, axis: "texture" },
  Intimate:    { energy: 0.30, bright: 0.45, modeBias: -0.2, density: 0.40, soft: 0.85, axis: "density" },
  Mysterious:  { energy: 0.45, bright: 0.30, modeBias: -0.5, density: 0.55, soft: 0.6, axis: "mode" },
  Energetic:   { energy: 0.92, bright: 0.70, modeBias: 0.4, density: 0.75, soft: 0.1, axis: "energy" },
  Heavenly:    { energy: 0.45, bright: 0.85, modeBias: 0.7, density: 0.40, soft: 0.85, axis: "brightness" },
  Lonely:      { energy: 0.25, bright: 0.30, modeBias: -0.8, density: 0.30, soft: 0.8, axis: "mode" },
  Spiritual:   { energy: 0.45, bright: 0.65, modeBias: 0.0, density: 0.55, soft: 0.7, axis: "texture" },
  Hopeful:     { energy: 0.65, bright: 0.75, modeBias: 0.7, density: 0.55, soft: 0.6, axis: "mode" },
  Bittersweet: { energy: 0.45, bright: 0.50, modeBias: -0.3, density: 0.45, soft: 0.7, axis: "mode" },
  Tense:       { energy: 0.75, bright: 0.45, modeBias: -0.6, density: 0.65, soft: 0.15, axis: "energy" },
  Triumphant:  { energy: 0.85, bright: 0.75, modeBias: 0.8, density: 0.85, soft: 0.2, axis: "energy" },
  Playful:     { energy: 0.78, bright: 0.75, modeBias: 0.5, density: 0.60, soft: 0.4, axis: "energy" },
  Seductive:   { energy: 0.45, bright: 0.35, modeBias: -0.3, density: 0.60, soft: 0.7, axis: "texture" },
  Reflective:  { energy: 0.30, bright: 0.45, modeBias: -0.4, density: 0.40, soft: 0.8, axis: "mode" },
  Raw:         { energy: 0.55, bright: 0.45, modeBias: -0.2, density: 0.55, soft: 0.4, axis: "texture" },
  Hazy:        { energy: 0.35, bright: 0.40, modeBias: -0.1, density: 0.40, soft: 0.85, axis: "density" },
  Weightless:  { energy: 0.30, bright: 0.75, modeBias: 0.4, density: 0.25, soft: 0.9, axis: "density" },
  Brooding:    { energy: 0.45, bright: 0.20, modeBias: -0.8, density: 0.70, soft: 0.3, axis: "mode" },
  Glowing:     { energy: 0.65, bright: 0.80, modeBias: 0.6, density: 0.60, soft: 0.5, axis: "brightness" },
  Restless:    { energy: 0.80, bright: 0.60, modeBias: -0.1, density: 0.65, soft: 0.2, axis: "energy" },
  Blissful:    { energy: 0.65, bright: 0.85, modeBias: 0.7, density: 0.55, soft: 0.7, axis: "brightness" },
  Midnight:    { energy: 0.40, bright: 0.25, modeBias: -0.6, density: 0.55, soft: 0.6, axis: "mode" },
  Summer:      { energy: 0.70, bright: 0.80, modeBias: 0.7, density: 0.60, soft: 0.5, axis: "brightness" },
  Winter:      { energy: 0.40, bright: 0.65, modeBias: -0.2, density: 0.40, soft: 0.7, axis: "texture" },
  Golden:      { energy: 0.55, bright: 0.70, modeBias: 0.6, density: 0.55, soft: 0.6, axis: "brightness" },
  Electric:    { energy: 0.92, bright: 0.85, modeBias: 0.4, density: 0.75, soft: 0.1, axis: "energy" },
  Oceanic:     { energy: 0.45, bright: 0.55, modeBias: 0.2, density: 0.50, soft: 0.75, axis: "texture" },
  Fragile:     { energy: 0.25, bright: 0.65, modeBias: -0.2, density: 0.25, soft: 0.95, axis: "density" },
  Velvet:      { energy: 0.40, bright: 0.40, modeBias: -0.2, density: 0.60, soft: 0.85, axis: "texture" },
  Chaotic:     { energy: 0.92, bright: 0.55, modeBias: -0.3, density: 0.80, soft: 0.05, axis: "energy" },
  Gentle:      { energy: 0.30, bright: 0.55, modeBias: 0.3, density: 0.35, soft: 0.95, axis: "density" },
  Transcendent:{ energy: 0.60, bright: 0.85, modeBias: 0.5, density: 0.55, soft: 0.7, axis: "brightness" },
  Soulful:     { energy: 0.55, bright: 0.55, modeBias: 0.2, density: 0.65, soft: 0.6, axis: "texture" },
  Anxious:     { energy: 0.75, bright: 0.45, modeBias: -0.7, density: 0.55, soft: 0.15, axis: "mode" },
  Uplifting:   { energy: 0.78, bright: 0.80, modeBias: 0.8, density: 0.60, soft: 0.5, axis: "mode" },
  Haunted:     { energy: 0.30, bright: 0.30, modeBias: -0.7, density: 0.45, soft: 0.6, axis: "mode" },
  Tender:      { energy: 0.40, bright: 0.60, modeBias: 0.2, density: 0.40, soft: 0.95, axis: "density" },
  Radiant:     { energy: 0.80, bright: 0.90, modeBias: 0.7, density: 0.70, soft: 0.4, axis: "brightness" },
  Stormy:      { energy: 0.70, bright: 0.40, modeBias: -0.5, density: 0.80, soft: 0.2, axis: "density" },
  Serene:      { energy: 0.30, bright: 0.65, modeBias: 0.3, density: 0.30, soft: 0.95, axis: "density" },
  Gritty:      { energy: 0.65, bright: 0.40, modeBias: -0.2, density: 0.65, soft: 0.15, axis: "texture" },
  Hypnotic:    { energy: 0.55, bright: 0.50, modeBias: -0.1, density: 0.65, soft: 0.5, axis: "texture" },
  Wistful:     { energy: 0.35, bright: 0.45, modeBias: -0.4, density: 0.40, soft: 0.85, axis: "mode" },
  Ethereal:    { energy: 0.35, bright: 0.85, modeBias: 0.3, density: 0.25, soft: 0.95, axis: "density" },
  Passionate:  { energy: 0.80, bright: 0.55, modeBias: -0.1, density: 0.75, soft: 0.25, axis: "energy" },
  Nocturnal:   { energy: 0.40, bright: 0.30, modeBias: -0.5, density: 0.50, soft: 0.7, axis: "mode" },
};

// contradictions — never pair these unless audio strongly supports
const CONTRADICT: Array<[string, string]> = [
  ["Serene", "Chaotic"], ["Serene", "Aggressive"], ["Gentle", "Chaotic"],
  ["Tender", "Gritty"], ["Weightless", "Heavy"], ["Bright", "Dark"],
  ["Euphoric", "Melancholy"], ["Blissful", "Brooding"], ["Radiant", "Haunted"],
];

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

function gauss(actual: number, target: number, width = 0.25) {
  const d = (actual - target) / width;
  return Math.exp(-d * d);
}

const ALL = new Set(MOODS);

export function suggestMoods(input: {
  features?: AudioFeatures | null;
  keyDetection?: KeyDetection | null;
  pitchHz?: number | null;
  title?: string;
  artist?: string;
  sourceType?: "upload" | "platform_link" | "raw_recording";
}): string[] {
  const { features, keyDetection, pitchHz, title, artist, sourceType } = input;
  const mode = keyDetection?.mode ?? null;
  const modeNum = mode === "major" ? 1 : mode === "minor" ? -1 : 0;

  // Derive feature targets. Without features, fall back to neutral midpoints
  // and rely on the seed jitter for variety.
  const energy = features ? features.energy / 100 : 0.55;
  const bright = features ? features.brightness : 0.5;
  const density = features ? features.densityScore : 0.5;
  const soft = features ? features.softnessScore : 0.6;
  const aggression = features ? features.aggressionScore : 0.3;

  // Deterministic but varied seed.
  const seed = hash(`${title ?? ""}|${artist ?? ""}|${Math.round(energy * 100)}|${Math.round(bright * 100)}|${keyDetection?.key ?? ""}|${sourceType ?? ""}`);

  const rawScore = (mood: string): number => {
    const p = PROF[mood];
    if (!p) return 0;
    let s = 0;
    s += gauss(energy, p.energy, 0.28) * 1.0;
    s += gauss(bright, p.bright, 0.30) * 0.9;
    s += gauss(density, p.density, 0.30) * 0.7;
    s += gauss(soft, p.soft, 0.35) * 0.5;
    // mode alignment
    s += (1 - Math.abs(modeNum - p.modeBias) * 0.5) * 0.6;
    // raw recording bias
    if (sourceType === "raw_recording") {
      if (mood === "Raw" || mood === "Intimate" || mood === "Reflective" || mood === "Tender" || mood === "Fragile") s += 0.6;
      if (mood === "Euphoric" || mood === "Triumphant" || mood === "Electric") s -= 0.4;
    }
    // pitch nudge for raw vocals
    if (sourceType === "raw_recording" && pitchHz) {
      if (pitchHz < 180 && (mood === "Brooding" || mood === "Velvet")) s += 0.3;
      if (pitchHz > 320 && (mood === "Fragile" || mood === "Ethereal")) s += 0.3;
    }
    // aggression coupling
    if (aggression > 0.6 && (mood === "Gritty" || mood === "Stormy" || mood === "Tense" || mood === "Chaotic")) s += 0.3;
    if (aggression < 0.25 && (mood === "Serene" || mood === "Tender" || mood === "Weightless")) s += 0.25;
    // deterministic jitter so tracks differ
    const j = ((hash(mood + ":" + seed) >>> 0) / 0xffffffff - 0.5) * 0.5;
    return s + j;
  };

  // Score every mood we know about.
  const scored = Object.keys(PROF)
    .filter((m) => ALL.has(m))
    .map((m) => ({ mood: m, score: rawScore(m), axis: PROF[m].axis }))
    .sort((a, b) => b.score - a.score);

  // Pick 1 best per axis where possible, then top up.
  const axes: Axis[] = ["energy", "brightness", "mode", "density", "texture"];
  const picked: string[] = [];
  const usedAxes = new Set<Axis>();

  const conflicts = (m: string) => {
    for (const [a, b] of CONTRADICT) {
      if ((m === a && picked.includes(b)) || (m === b && picked.includes(a))) {
        // allow only if both score very high and audio is genuinely chaotic
        if (aggression < 0.7) return true;
      }
    }
    return false;
  };

  for (const axis of axes) {
    const cand = scored.find((s) => s.axis === axis && !picked.includes(s.mood) && !conflicts(s.mood));
    if (cand) { picked.push(cand.mood); usedAxes.add(axis); }
    if (picked.length >= 4) break;
  }
  // top up to 3-4
  for (const s of scored) {
    if (picked.length >= 4) break;
    if (picked.includes(s.mood)) continue;
    if (conflicts(s.mood)) continue;
    picked.push(s.mood);
  }

  // Always trim to 4 and at least 2.
  return picked.slice(0, 4);
}
