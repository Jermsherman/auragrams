import type { PitchCenter, SourceType, UserColorInfluence } from "./aura";
import type { Track } from "./tracks";
import type { AudioFeatures } from "./audioFeatures";
import type { AudioIdentity } from "./audioSignature";
import type { KeyDetection } from "./keyDetect";

export type SoundMeasurements = {
  bass?: number | null;
  mid?: number | null;
  treble?: number | null;
  brightness?: number | null;
};

export type GenerateAuraSource = {
  id: string;
  title: string;
  artist: string;
  moods: string[];
  detectedKey?: string | null;
  pitchCenter?: PitchCenter | null;
  energyOverride?: number | null;
  keyConfidence?: number | null;
  sourceType?: SourceType;
  userColorInfluence?: UserColorInfluence | null;
  vibeSeed?: string | null;
  signature?: string | null;
  bpm?: number | null;
  densityScore?: number | null;
  sound?: SoundMeasurements | null;
};

/** One derivation path for Create, Preview, Edit, and Reload. */
export function buildGenerateAuraInput(source: GenerateAuraSource) {
  return {
    id: source.id,
    title: source.title,
    artist: source.artist,
    moods: source.moods,
    detectedKey: source.detectedKey ?? null,
    pitchCenter: source.pitchCenter ?? null,
    energyOverride: source.energyOverride ?? null,
    keyConfidence: source.keyConfidence ?? null,
    sourceType: source.sourceType,
    userColorInfluence: source.userColorInfluence ?? null,
    vibeSeed: source.vibeSeed ?? null,
    signature: source.signature ?? null,
    bpm: source.bpm ?? null,
    densityScore: source.densityScore ?? null,
    sound: source.sound ?? null,
  };
}

export function generateAuraInputFromTrack(
  track: Track,
  extras: {
    moods?: string[];
    vibeSeed?: string | null;
    userColorInfluence?: UserColorInfluence | null;
    previewId?: string;
  } = {},
) {
  const identity = track.audioIdentity;
  return buildGenerateAuraInput({
    id: extras.previewId ?? track.id,
    title: track.title,
    artist: track.artist,
    moods: extras.moods ?? track.moods ?? [],
    detectedKey: track.detectedKey ?? null,
    pitchCenter: track.pitchCenter ?? null,
    energyOverride: track.detectedEnergy ?? track.energy ?? null,
    keyConfidence: track.keyConfidence ?? null,
    sourceType: track.sourceType,
    userColorInfluence: extras.userColorInfluence ?? track.userColorInfluence ?? null,
    vibeSeed: extras.vibeSeed ?? track.influenceSettings?.vibeNote ?? null,
    signature: identity?.signature ?? null,
    bpm: identity?.bpm ?? null,
    densityScore: track.densityScore ?? null,
    sound: track.soundMeasurements ?? null,
  });
}

export function generateAuraInputFromCreate(opts: {
  id: string;
  title: string;
  artist: string;
  moods: string[];
  keyDetection: KeyDetection | null;
  pitchCenter: PitchCenter | null;
  features: AudioFeatures | null;
  audioId: AudioIdentity | null;
  sourceType: SourceType;
  userColorInfluence: UserColorInfluence;
}) {
  return buildGenerateAuraInput({
    id: opts.id,
    title: opts.title,
    artist: opts.artist,
    moods: opts.moods,
    detectedKey: opts.keyDetection?.key ?? null,
    pitchCenter: opts.pitchCenter,
    energyOverride: opts.features?.energy ?? null,
    keyConfidence: opts.keyDetection?.confidence ?? null,
    sourceType: opts.sourceType,
    userColorInfluence: opts.userColorInfluence,
    signature: opts.audioId?.signature ?? null,
    bpm: opts.audioId?.bpm ?? null,
    densityScore: opts.features?.densityScore ?? null,
    sound: opts.features
      ? {
          bass: opts.features.bands.bass,
          mid: opts.features.bands.mid,
          treble: opts.features.bands.treble,
          brightness: opts.features.brightness,
        }
      : null,
  });
}
