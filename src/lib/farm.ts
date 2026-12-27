// Aura Farm: a saved collection of generated auras. Stored in localStorage.
// We never store full audio file blobs here — only metadata.

import type { Track, Provider } from "./tracks";
import type { PaletteKey, AuraPalette, PitchCenter, UserColorInfluence } from "./aura";
import { normalizeCoreShape, type CoreShape } from "./coreShape";
import { persistableMoodTags } from "./moodGroups";
import { readArtworkBackup, readVisualStyle, type ArtworkBackup, type VisualStyle } from "./visualStyle";

export type SourceType = "upload" | "platform_link" | "external_link" | "raw_recording";

export type SavedAura = {
  id: string;
  /** Owner's profile id (when known from cloud). Used for owner gating. */
  userId?: string;
  /** Publishing state from the cloud row (draft | unlisted | public). */
  status?: import("./auraStatus").AuraStatus;
  createdAt: number;
  trackTitle: string;
  artistName: string;
  artistHandle: string;
  sourceType: SourceType;
  platformName?: string;
  platformUrl?: string;
  embedUrl?: string;
  provider?: Provider;
  moodTags: string[];
  auraName: string;
  auraDescription: string;
  energyLevel: number;
  palette: PaletteKey;
  seed: number;
  hasVocals?: boolean;
  bands?: import("./auraBands").BandsConfig;
  coverDataUrl?: string;
  musicalKey?: string;
  tempoBand?: string;
  density?: string;
  paletteName?: string;
  vibeDescription?: string;
  motionKeywords?: string[];
  colors?: AuraPalette;
  keyDetected?: boolean;
  pitchCenter?: PitchCenter;
  keyConfidence?: number;
  userColorInfluence?: UserColorInfluence;
  colorGuided?: boolean;
  visibilityMode?: "artist" | "username" | "anonymous";
  influenceSettings?: {
    moodTags: string[];
    userColorInfluence: UserColorInfluence;
    vibeNote: string;
    visibilityMode: "artist" | "username" | "anonymous";
    updatedAt: string;
  };
  audioStoragePath?: string;
  audioPublicUrl?: string;
  audioFileName?: string;
  audioMimeType?: string;
  audioSizeBytes?: number;
  audioDurationSeconds?: number;
  /** Safe uploaded-audio flag derived from source metadata, never from a private path. */
  hasUploadedAudio?: boolean;
  audioIdentity?: import("./audioSignature").AudioIdentity;
  songNote?: string;
  coreShape?: CoreShape;
  visualStyle?: VisualStyle;
  previousArtwork?: ArtworkBackup;
  soundMeasurements?: { bass?: number; mid?: number; treble?: number; brightness?: number };
};

function hydrateSaved(a: SavedAura): SavedAura {
  return {
    ...a,
    coreShape: normalizeCoreShape(a.coreShape),
    visualStyle: readVisualStyle(a.visualStyle),
    previousArtwork: a.previousArtwork ? readArtworkBackup(a.previousArtwork) : a.previousArtwork,
  };
}

const KEY = "auragram_farm_auras";

function read(): Record<string, SavedAura> {
  if (typeof window === "undefined") return {};
  try {
    return JSON.parse(localStorage.getItem(KEY) || "{}");
  } catch {
    return {};
  }
}

function write(map: Record<string, SavedAura>) {
  try {
    localStorage.setItem(KEY, JSON.stringify(map));
  } catch {
    throw new Error("Could not save this Aura on this device. Free some storage and try again.");
  }
}

export function getSavedAuras(): SavedAura[] {
  return Object.values(read())
    .map(hydrateSaved)
    .sort((a, b) => b.createdAt - a.createdAt);
}

export function isAuraSaved(id: string): boolean {
  return !!read()[id];
}

export function getSavedAura(id: string): SavedAura | undefined {
  const row = read()[id];
  return row ? hydrateSaved(row) : undefined;
}

type DurableAudioMeta = Pick<
  SavedAura,
  | "audioStoragePath"
  | "audioPublicUrl"
  | "audioFileName"
  | "audioMimeType"
  | "audioSizeBytes"
  | "audioDurationSeconds"
>;

function definedAudioMeta(meta: DurableAudioMeta): DurableAudioMeta {
  const next: DurableAudioMeta = {};
  if (meta.audioStoragePath) next.audioStoragePath = meta.audioStoragePath;
  if (meta.audioPublicUrl) next.audioPublicUrl = meta.audioPublicUrl;
  if (meta.audioFileName) next.audioFileName = meta.audioFileName;
  if (meta.audioMimeType) next.audioMimeType = meta.audioMimeType;
  if (typeof meta.audioSizeBytes === "number") next.audioSizeBytes = meta.audioSizeBytes;
  if (typeof meta.audioDurationSeconds === "number") next.audioDurationSeconds = meta.audioDurationSeconds;
  return next;
}

/** Write durable cloud audio metadata onto the local My Auras copy. */
export function persistDurableAudioLocally(auraId: string, meta: DurableAudioMeta) {
  const all = read();
  const existing = all[auraId];
  if (!existing) return;
  all[auraId] = { ...existing, ...definedAudioMeta(meta) };
  write(all);
}

function preservedAudio(
  incoming: DurableAudioMeta,
  existing: SavedAura | undefined,
  clearAudio: boolean,
): DurableAudioMeta {
  if (clearAudio) {
    return {
      audioStoragePath: undefined,
      audioPublicUrl: undefined,
      audioFileName: undefined,
      audioMimeType: undefined,
      audioSizeBytes: undefined,
      audioDurationSeconds: undefined,
    };
  }
  return {
    audioStoragePath: incoming.audioStoragePath ?? existing?.audioStoragePath,
    audioPublicUrl: incoming.audioPublicUrl ?? existing?.audioPublicUrl,
    audioFileName: incoming.audioFileName ?? existing?.audioFileName,
    audioMimeType: incoming.audioMimeType ?? existing?.audioMimeType,
    audioSizeBytes: incoming.audioSizeBytes ?? existing?.audioSizeBytes,
    audioDurationSeconds: incoming.audioDurationSeconds ?? existing?.audioDurationSeconds,
  };
}

export function deleteAura(id: string) {
  const all = read();
  delete all[id];
  write(all);
}

export function savedAuraFromTrack(t: Track): SavedAura {
  return saveAuraFromTrackInternal(t, false);
}

export function saveAuraFromTrack(t: Track, opts: { clearAudio?: boolean } = {}): SavedAura {
  return saveAuraFromTrackInternal(t, true, opts.clearAudio === true);
}

function saveAuraFromTrackInternal(t: Track, persist: boolean, clearAudio = false): SavedAura {
  const sourceType: SourceType = t.sourceType === "raw_recording"
    ? "raw_recording"
    : t.hasLocalAudio
      ? "upload"
      : t.provider === "external" || !t.provider
        ? t.streamUrl
          ? "external_link"
          : "upload"
        : "platform_link";

  const aura: SavedAura = {
    id: t.id,
    createdAt: Date.now(),
    trackTitle: t.title,
    artistName: t.artist,
    artistHandle: t.artistHandle,
    sourceType,
    platformName:
      t.provider && t.provider !== "external" ? prettyProvider(t.provider) : undefined,
    platformUrl: t.streamUrl,
    embedUrl: t.embedUrl,
    provider: t.provider,
    moodTags: persistableMoodTags(t.moods),
    auraName: t.auraName,
    auraDescription: t.description,
    energyLevel: t.energy,
    palette: t.palette,
    seed: t.seed,
    hasVocals: t.hasVocals,
    bands: t.bands,
    coverDataUrl: t.coverDataUrl,
    musicalKey: t.musicalKey,
    tempoBand: t.tempoBand,
    density: t.density,
    paletteName: t.paletteName,
    vibeDescription: t.vibeDescription,
    motionKeywords: t.motionKeywords,
    colors: t.colors,
    keyDetected: t.keyDetected,
    pitchCenter: t.pitchCenter,
    keyConfidence: t.keyConfidence,
    userColorInfluence: t.userColorInfluence,
    colorGuided: t.colorGuided,
    visibilityMode: t.visibilityMode,
    influenceSettings: t.influenceSettings,
    ...preservedAudio(
      {
        audioStoragePath: t.audioStoragePath,
        audioPublicUrl: t.audioPublicUrl,
        audioFileName: t.audioFileName,
        audioMimeType: t.audioMimeType,
        audioSizeBytes: t.audioSizeBytes,
        audioDurationSeconds: t.audioDurationSeconds,
      },
      persist ? read()[t.id] : undefined,
      clearAudio,
    ),
    audioIdentity: t.audioIdentity,
    songNote: t.songNote,
    coreShape: normalizeCoreShape(t.coreShape),
    visualStyle: readVisualStyle(t.visualStyle),
    previousArtwork: t.previousArtwork ? readArtworkBackup(t.previousArtwork) : t.previousArtwork,
    soundMeasurements: t.soundMeasurements,
  };

  if (persist) {
    const all = read();
    all[t.id] = aura;
    write(all);
  }
  return aura;
}

function prettyProvider(p: Provider): string {
  return (
    {
      spotify: "Spotify",
      youtube: "YouTube",
      "youtube-music": "YouTube Music",
      soundcloud: "SoundCloud",
      apple: "Apple Music",
      audiomack: "Audiomack",
      bandcamp: "Bandcamp",
      tidal: "Tidal",
      deezer: "Deezer",
      amazon: "Amazon Music",
      pandora: "Pandora",
      boomplay: "Boomplay",
      audius: "Audius",
      smartlink: "Smart Link",
      external: "External Link",
    }[p] ?? "External Link"
  );
}
