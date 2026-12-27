// Post-upload song result layers: recording facts, artist styling, and
// approved public words stay separate. Analysis never overwrites saved artwork.

import { KEY_MIN_CONFIDENCE, type AudioIdentity } from "./audioSignature";
import { BAND_LABELS, BAND_ORDER, resolveBands, type BandsConfig } from "./auraBands";
import { coreShapeLabel, normalizeCoreShape, type CoreShape } from "./coreShape";
import type { Track } from "./tracks";
import type { SongReading } from "./songContour";
import { formatSongClock } from "./songTimestamp";

export type SoundMeasurements = {
  bass?: number;
  mid?: number;
  treble?: number;
  brightness?: number;
};

export type RecordingMeasurements = {
  tempoBpm: number | null;
  musicalKey: string | null;
  durationSec: number | null;
  durationLabel: string | null;
  frequencyBalance: string | null;
};

export type EditableStyling = {
  coreShape: CoreShape;
  coreLabel: string;
  paletteLabel: string;
  bandAssignments: string[];
};

export type ApprovedPublicWords = {
  moods: string[];
  artistNote: string;
};

const ARTWORK_KEYS = [
  "coreShape",
  "moods",
  "colors",
  "palette",
  "paletteName",
  "auraName",
  "bands",
  "hasVocals",
  "songNote",
  "vibeDescription",
  "userColorInfluence",
  "influenceSettings",
  "visibilityMode",
  "visualStyle",
  "previousArtwork",
] as const;

function confidentKey(track: Track, reading: SongReading | null): string | null {
  if (track.audioIdentity) {
    if (
      track.keyDetected &&
      track.musicalKey &&
      track.musicalKey !== "Unknown" &&
      (track.keyConfidence ?? 0) >= KEY_MIN_CONFIDENCE
    ) {
      return track.musicalKey;
    }
    return null;
  }
  if (reading?.key && reading.key.confidence >= KEY_MIN_CONFIDENCE) {
    return reading.key.key;
  }
  return track.musicalKey && track.musicalKey !== "Unknown" ? track.musicalKey : null;
}

export function frequencyBalanceLabel(sound: SoundMeasurements | null | undefined): string | null {
  if (!sound) return null;
  const bass = typeof sound.bass === "number" ? sound.bass : null;
  const mid = typeof sound.mid === "number" ? sound.mid : null;
  const treble = typeof sound.treble === "number" ? sound.treble : null;
  if (bass == null && mid == null && treble == null) return null;
  const b = bass ?? 0;
  const m = mid ?? 0;
  const t = treble ?? 0;
  if (b >= m && b >= t && b - Math.max(m, t) >= 0.08) return "Low end leads";
  if (t >= b && t >= m && t - Math.max(b, m) >= 0.08) return "Highs lead";
  if (m >= b && m >= t && m - Math.max(b, t) >= 0.08) return "Mids lead";
  return "Balanced across the mix";
}

export function recordingMeasurements(
  track: Track,
  reading: SongReading | null = null,
): RecordingMeasurements {
  const identity: AudioIdentity | null = track.audioIdentity ?? reading?.identity ?? null;
  const durationSec =
    (typeof identity?.durationSec === "number" && identity.durationSec > 0
      ? identity.durationSec
      : null) ??
    (typeof track.audioDurationSeconds === "number" && track.audioDurationSeconds > 0
      ? track.audioDurationSeconds
      : null);
  const tempoBpm =
    identity?.bpm != null && Number.isFinite(identity.bpm) ? Math.round(identity.bpm) : null;
  return {
    tempoBpm,
    musicalKey: confidentKey(track, reading),
    durationSec,
    durationLabel: durationSec != null ? formatSongClock(durationSec) : null,
    frequencyBalance: frequencyBalanceLabel(track.soundMeasurements),
  };
}

export function editableStyling(track: Track): EditableStyling {
  const bands: BandsConfig = resolveBands(track.bands);
  const bandAssignments = BAND_ORDER.map((key) => {
    if (key === "vocal" && track.hasVocals === false) return `${BAND_LABELS[key]} off`;
    return bands[key].enabled ? `${BAND_LABELS[key]} on` : `${BAND_LABELS[key]} off`;
  });
  return {
    coreShape: normalizeCoreShape(track.coreShape),
    coreLabel: coreShapeLabel(track.coreShape),
    paletteLabel: track.paletteName || track.palette,
    bandAssignments,
  };
}

export function approvedPublicWords(track: Track, note = ""): ApprovedPublicWords {
  return {
    moods: (track.moods ?? []).filter(Boolean),
    artistNote: (note || track.songNote || "").trim(),
  };
}

/**
 * Apply a new sound reading without touching published Core, moods, palette,
 * bands, or artwork. Display-only callers can ignore the return and keep
 * using `reading` for measurements.
 */
export function applyAnalysisPreservingArtwork(
  track: Track,
  analysis: {
    audioIdentity?: AudioIdentity;
    musicalKey?: string;
    keyConfidence?: number;
    keyDetected?: boolean;
    soundMeasurements?: SoundMeasurements;
    audioDurationSeconds?: number;
  },
): Track {
  const next: Track = {
    ...track,
    audioIdentity: analysis.audioIdentity ?? track.audioIdentity,
    musicalKey: analysis.musicalKey ?? track.musicalKey,
    keyConfidence: analysis.keyConfidence ?? track.keyConfidence,
    keyDetected: analysis.keyDetected ?? track.keyDetected,
    soundMeasurements: analysis.soundMeasurements ?? track.soundMeasurements,
    audioDurationSeconds: analysis.audioDurationSeconds ?? track.audioDurationSeconds,
  };
  for (const key of ARTWORK_KEYS) {
    (next as Record<string, unknown>)[key] = track[key];
  }
  return next;
}

export function songViewHasEnergyRating(text: string): boolean {
  return /energy rating|energy score|\benergy\s*[:=]\s*\d|\b\d+(\.\d+)?\s*\/\s*100\b/i.test(text);
}
