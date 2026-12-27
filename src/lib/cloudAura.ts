// Thin wrappers around Supabase for auras, artist profiles, and auracles.
// Owner-side reads/writes only — public reads use the same client (RLS allows public select).

import { supabase } from "@/integrations/supabase/client";
import { getSignedAudioUrl, getSignedAudioUrls, getAuraPlaybackUrlOrNull } from "./audioStorage";
import type { ArtistProfile, VisibilityMode } from "./identity";
import type { SavedAura } from "./farm";
import { resolveBands } from "./auraBands";
import type { Auracle } from "./auracle";
import { isAudioIdentity } from "./audioSignature";
import { normalizeCoreShape, readCoreShape } from "./coreShape";
import { readArtworkBackup, readVisualStyle, visualStylePayload, type ArtworkBackup } from "./visualStyle";
import { persistableMoodTags } from "./moodGroups";

export type CloudAuraRow = {
  id: string;
  user_id: string;
  artist_profile_id: string | null;
  visibility_mode: VisibilityMode;
  status: import("./auraStatus").AuraStatus;
  is_anonymous: boolean;
  track_title: string;
  source_type: string | null;
  platform_name: string | null;
  platform_url: string | null;
  embed_url: string | null;
  mood_tags: string[];
  detected_key: string | null;
  pitch_center: string | null;
  energy_level: number | null;
  aura_name: string | null;
  aura_description: string | null;
  vibe_description: string | null;
  color_palette: unknown;
  palette_name: string | null;
  visual_style: unknown;
  public_artist_name: string | null;
  public_handle: string | null;
  extra: Record<string, unknown>;
  audio_storage_path: string | null;
  audio_public_url: string | null;
  audio_file_name: string | null;
  audio_mime_type: string | null;
  audio_size_bytes: number | null;
  audio_duration_seconds: number | null;
  insight: unknown;
  created_at: string;
  updated_at: string;
};

// ------------- Artist profiles -------------

export async function listMyArtistProfiles(profileId: string): Promise<ArtistProfile[]> {
  const { data, error } = await supabase
    .from("artist_profiles")
    .select("id,user_id,artist_name,artist_handle,bio,profile_image_url")
    .eq("user_id", profileId)
    .order("created_at", { ascending: true });
  if (error) throw error;
  return (data as ArtistProfile[]) ?? [];
}

export async function createArtistProfile(input: {
  user_id: string;
  artist_name: string;
  artist_handle?: string | null;
  bio?: string | null;
  profile_image_url?: string | null;
}): Promise<ArtistProfile> {
  const { data, error } = await supabase
    .from("artist_profiles")
    .insert(input)
    .select("id,user_id,artist_name,artist_handle,bio,profile_image_url")
    .single();
  if (error) throw error;
  return data as ArtistProfile;
}

export async function updateArtistProfile(id: string, patch: Partial<ArtistProfile>) {
  const { error } = await supabase.from("artist_profiles").update(patch).eq("id", id);
  if (error) throw error;
}

export async function deleteArtistProfile(id: string) {
  const { error } = await supabase.from("artist_profiles").delete().eq("id", id);
  if (error) throw error;
}

// ------------- Auras -------------

export type CloudAudioWrite = {
  audio_storage_path?: string | null;
  audio_public_url?: null;
  audio_file_name?: string | null;
  audio_mime_type?: string | null;
  audio_size_bytes?: number | null;
  audio_duration_seconds?: number | null;
};

/**
 * Build the audio columns for a cloud write.
 * Updates omit absent audio fields so a missing local path cannot clobber
 * the stored `audio_storage_path`. Clearing is reserved for `clearAudio`.
 */
export function resolveCloudAudioFields(opts: {
  saved: Pick<
    SavedAura,
    | "audioStoragePath"
    | "audioFileName"
    | "audioMimeType"
    | "audioSizeBytes"
    | "audioDurationSeconds"
  >;
  existing?: {
    audio_storage_path?: string | null;
    audio_file_name?: string | null;
    audio_mime_type?: string | null;
    audio_size_bytes?: number | null;
    audio_duration_seconds?: number | null;
  } | null;
  clearAudio?: boolean;
  isUpdate: boolean;
}): CloudAudioWrite {
  if (opts.clearAudio) {
    return {
      audio_storage_path: null,
      audio_public_url: null,
      audio_file_name: null,
      audio_mime_type: null,
      audio_size_bytes: null,
      audio_duration_seconds: null,
    };
  }

  const path = opts.saved.audioStoragePath;
  if (typeof path === "string" && path.length > 0) {
    return {
      audio_storage_path: path,
      audio_public_url: null,
      audio_file_name: opts.saved.audioFileName ?? opts.existing?.audio_file_name ?? null,
      audio_mime_type: opts.saved.audioMimeType ?? opts.existing?.audio_mime_type ?? null,
      audio_size_bytes: opts.saved.audioSizeBytes ?? opts.existing?.audio_size_bytes ?? null,
      audio_duration_seconds:
        opts.saved.audioDurationSeconds ?? opts.existing?.audio_duration_seconds ?? null,
    };
  }

  // Existing cloud Aura: leave stored audio columns untouched.
  if (opts.isUpdate) return {};

  return {
    audio_storage_path: null,
    audio_public_url: null,
    audio_file_name: opts.saved.audioFileName ?? null,
    audio_mime_type: opts.saved.audioMimeType ?? null,
    audio_size_bytes: opts.saved.audioSizeBytes ?? null,
    audio_duration_seconds: opts.saved.audioDurationSeconds ?? null,
  };
}

/** Safe, non-private signal that an Aura has uploaded audio. */
export function auraHasUploadedAudio(row: {
  source_type?: string | null;
  audio_file_name?: string | null;
  audio_duration_seconds?: number | null;
  audio_storage_path?: string | null;
}): boolean {
  if (row.source_type === "upload" || row.source_type === "raw_recording") return true;
  if (row.audio_file_name) return true;
  if (typeof row.audio_duration_seconds === "number") return true;
  // Owner reads may include the private path; public/unlisted RPCs omit it.
  if (row.audio_storage_path) return true;
  return false;
}

/** Choose the uploaded-track layout from safe source metadata, not a private path. */
export function shouldRenderUploadedAuraView(track: {
  hasLocalAudio?: boolean;
  hasUploadedAudio?: boolean;
  sourceType?: string | null;
  audioFileName?: string | null;
}): boolean {
  if (track.hasLocalAudio || track.hasUploadedAudio) return true;
  if (track.sourceType === "upload" || track.sourceType === "raw_recording") return true;
  if (track.audioFileName) return true;
  return false;
}

/** Private storage paths stay off public/unlisted payloads. */
export function publicSafeAudioStoragePath(
  row: { audio_storage_path?: string | null; user_id?: string | null },
  viewerProfileId?: string | null,
): string | undefined {
  if (viewerProfileId && row.user_id === viewerProfileId) {
    return row.audio_storage_path ?? undefined;
  }
  return undefined;
}

export async function saveAuraToCloud(opts: {
  saved: SavedAura;
  userId: string;
  visibilityMode: VisibilityMode;
  artistProfileId: string | null;
  publicArtistName: string | null;
  publicHandle: string | null;
  clearAudio?: boolean;
}) {
  const { saved, userId, visibilityMode, artistProfileId, publicArtistName, publicHandle } = opts;

  // Upload base64 cover to storage instead of bloating the JSON column.
  let coverUrl: string | null = saved.coverDataUrl ?? null;
  if (coverUrl && coverUrl.startsWith("data:")) {
    try {
      coverUrl = await uploadAuraCover(saved.id, coverUrl);
    } catch (e) {
      console.warn("[saveAuraToCloud] cover upload failed, dropping", e);
      coverUrl = null;
    }
  }

  const row = {
    id: saved.id,
    user_id: userId,
    artist_profile_id: artistProfileId,
    visibility_mode: visibilityMode,
    track_title: saved.trackTitle,
    source_type: saved.sourceType,
    platform_name: saved.platformName ?? null,
    platform_url: saved.platformUrl ?? null,
    embed_url: saved.embedUrl ?? null,
    mood_tags: persistableMoodTags(saved.moodTags),
    detected_key: saved.musicalKey ?? null,
    pitch_center: saved.pitchCenter ? `${saved.pitchCenter.note} · ${Math.round(saved.pitchCenter.hz)}Hz` : null,
    energy_level: saved.energyLevel ?? null,
    aura_name: saved.auraName,
    aura_description: saved.auraDescription,
    vibe_description: saved.vibeDescription ?? null,
    color_palette: saved.colors ?? null,
    palette_name: saved.paletteName ?? saved.palette,
    visual_style: {
      palette: saved.palette,
      seed: saved.seed,
      hasVocals: saved.hasVocals !== false,
      bands: saved.bands ?? null,

      density: saved.density,
      tempoBand: saved.tempoBand,
      motionKeywords: saved.motionKeywords,
      coreShape: normalizeCoreShape(saved.coreShape),
      ...visualStylePayload(saved.visualStyle),
    },
    public_artist_name: publicArtistName,
    public_handle: publicHandle,
    extra: {
      coverUrl: coverUrl ?? null,
      keyConfidence: saved.keyConfidence,
      userColorInfluence: saved.userColorInfluence ?? null,
      colorGuided: saved.colorGuided ?? false,
      influenceSettings: saved.influenceSettings ?? null,
      keyDetected: saved.keyDetected ?? null,
      audioIdentity: saved.audioIdentity ?? null,
      songNote: saved.songNote ?? null,
      coreShape: normalizeCoreShape(saved.coreShape),
      soundMeasurements: saved.soundMeasurements ?? null,
      previousArtwork: saved.previousArtwork ? readArtworkBackup(saved.previousArtwork) ?? null : null,
    },
  };

  const { data: existing } = await supabase
    .from("auras")
    .select(
      "id,audio_storage_path,audio_file_name,audio_mime_type,audio_size_bytes,audio_duration_seconds",
    )
    .eq("id", saved.id)
    .maybeSingle();

  const audioFields = resolveCloudAudioFields({
    saved,
    existing: existing ?? null,
    clearAudio: opts.clearAudio === true,
    isUpdate: !!existing,
  });
  const payload = { ...row, ...audioFields };

  const { error } = existing
    ? await supabase.from("auras").update(payload).eq("id", saved.id)
    : await supabase.from("auras").upsert(payload);
  if (error) throw error;

  // Auras identified from their own audio never ask a model to describe them.
  // Older Auras keep the idempotent Song Personality Profile generation.
  if (!saved.audioIdentity) void triggerInsightGeneration(saved.id);
}

async function triggerInsightGeneration(auraId: string) {
  try {
    const { generateAuraInsight } = await import("./auraInsight.functions");
    await generateAuraInsight({ data: { auraId } });
  } catch (e) {
    console.warn("[triggerInsightGeneration] failed", e);
  }
}

async function uploadAuraCover(auraId: string, dataUrl: string): Promise<string | null> {
  const { data: u } = await supabase.auth.getUser();
  if (!u.user) return null;
  const res = await fetch(dataUrl);
  const blob = await res.blob();
  const path = `covers/${u.user.id}/${auraId}.jpg`;
  const { error } = await supabase.storage
    .from("auralink-images")
    .upload(path, blob, { contentType: blob.type || "image/jpeg", upsert: true });
  if (error) throw error;
  const { data: pub } = supabase.storage.from("auralink-images").getPublicUrl(path);
  return pub.publicUrl;
}

export async function listMyAuras(profileId: string): Promise<CloudAuraRow[]> {
  const { data, error } = await supabase
    .from("auras")
    .select("*")
    .eq("user_id", profileId)
    .order("created_at", { ascending: false });
  if (error) throw error;
  return (data as CloudAuraRow[]) ?? [];
}

/**
 * Fetch one Aura for a viewer. RLS returns it directly when the viewer owns it
 * or it is public; unlisted Auras come back through the security-definer RPC
 * (exact-id access only). Drafts belonging to someone else resolve to null.
 */
export async function getPublicAura(id: string): Promise<CloudAuraRow | null> {
  const { data } = await supabase.from("auras").select("*").eq("id", id).maybeSingle();
  if (data) return data as unknown as CloudAuraRow;
  const rows = await getShareableAuras([id]);
  return rows[0] ?? null;
}

/** Public-safe fetch for public + unlisted Auras by exact ids (no drafts). */
export async function getShareableAuras(ids: string[]): Promise<CloudAuraRow[]> {
  const unique = Array.from(new Set(ids.filter(Boolean)));
  if (!unique.length) return [];
  const { data, error } = await supabase.rpc("get_shareable_auras", { _ids: unique });
  if (error || !data) return [];
  return (data as unknown as CloudAuraRow[]) ?? [];
}

/**
 * Fill audioPublicUrl via the authorized playback endpoint. Works for public,
 * unlisted, and owner-viewed Auras; drafts viewed by others stay silent.
 */
export async function hydratePublicAuraAudioUrls<T extends { id: string; audioPublicUrl?: string }>(
  items: T[],
): Promise<T[]> {
  await Promise.all(
    items.map(async (item) => {
      if (item.audioPublicUrl) return;
      const url = await getAuraPlaybackUrlOrNull(item.id);
      if (url) item.audioPublicUrl = url;
    }),
  );
  return items;
}

export async function deleteAura(id: string, profileId?: string) {
  let q = supabase.from("auras").delete().eq("id", id);
  if (profileId) q = q.eq("user_id", profileId);
  const { error } = await q;
  if (error) throw error;
}

export async function deleteAuraAudio(storagePath: string | null | undefined): Promise<void> {
  if (!storagePath) return;
  // Await + retry once. The caller is responsible for surfacing a toast on failure.
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const { error } = await supabase.storage.from("auragram-audio").remove([storagePath]);
      if (!error) return;
      if (attempt === 1) {
        console.error("[deleteAuraAudio] failed", error);
        throw error;
      }
    } catch (e) {
      if (attempt === 1) {
        console.error("[deleteAuraAudio] threw", e);
        throw e;
      }
    }
  }
}

/**
 * Populate audioPublicUrl on a batch of SavedAura via short-lived signed URLs.
 * Mutates in place and returns the same array for convenience.
 */
export async function hydrateSavedAuraAudioUrls<T extends { audioStoragePath?: string; audioPublicUrl?: string }>(
  items: T[],
): Promise<T[]> {
  const paths = items.map((i) => i.audioStoragePath).filter((p): p is string => !!p);
  if (paths.length === 0) return items;
  const signed = await getSignedAudioUrls(paths);
  for (const item of items) {
    const p = item.audioStoragePath;
    if (p && signed.has(p)) item.audioPublicUrl = signed.get(p);
  }
  return items;
}

/** Convenience for single-row fetches; returns a signed URL for the row's audio (if any). */
export async function signRowAudio(row: CloudAuraRow | null | undefined): Promise<string | null> {
  return getSignedAudioUrl(row?.audio_storage_path ?? null);
}

/** Translate a CloudAuraRow into the SavedAura shape used by Farm/AuraLink views. */
export function mapAuraRowToSaved(row: CloudAuraRow): import("./farm").SavedAura {
  const visual = (row.visual_style ?? {}) as {
    palette?: string;
    seed?: number;
    density?: string;
    hasVocals?: boolean;
    bands?: unknown;
    tempoBand?: string;
    motionKeywords?: string[];
    coreShape?: unknown;
    version?: unknown;
    renderer?: unknown;
  };

  const extra = (row.extra ?? {}) as {
    coverDataUrl?: string;
    coverUrl?: string;
    userColorInfluence?: import("./aura").UserColorInfluence;
    colorGuided?: boolean;
    influenceSettings?: import("./farm").SavedAura["influenceSettings"];
    keyConfidence?: number;
    keyDetected?: boolean | null;
    audioIdentity?: unknown;
    songNote?: string | null;
    coreShape?: unknown;
    soundMeasurements?: { bass?: number; mid?: number; treble?: number; brightness?: number } | null;
    previousArtwork?: ArtworkBackup | null;
  };
  const anon = row.visibility_mode === "anonymous";
  return {
    id: row.id,
    userId: row.user_id,
    status: row.status,
    createdAt: new Date(row.created_at).getTime(),
    trackTitle: row.track_title,
    artistName: anon ? "" : (row.public_artist_name ?? ""),
    artistHandle: anon ? "" : (row.public_handle ?? ""),
    sourceType: (row.source_type as import("./farm").SourceType) ?? "upload",
    platformName: row.platform_name ?? undefined,
    platformUrl: row.platform_url ?? undefined,
    embedUrl: row.embed_url ?? undefined,
    moodTags: row.mood_tags ?? [],
    auraName: row.aura_name ?? row.track_title,
    auraDescription: row.aura_description ?? "",
    energyLevel: Number(row.energy_level ?? 0.6),
    palette: ((visual.palette ?? row.palette_name) as import("./aura").PaletteKey) ?? "amethyst",
    seed: Number(visual.seed ?? 0),
    hasVocals: visual.hasVocals !== false,
    bands: visual.bands ? resolveBands(visual.bands) : undefined,

    coverDataUrl: extra.coverUrl ?? extra.coverDataUrl,
    musicalKey: row.detected_key ?? undefined,
    tempoBand: visual.tempoBand,
    density: visual.density,
    paletteName: row.palette_name ?? undefined,
    vibeDescription: row.vibe_description ?? undefined,
    motionKeywords: visual.motionKeywords,
    colors: (row.color_palette as import("./aura").AuraPalette | null) ?? undefined,
    userColorInfluence: extra.userColorInfluence,
    colorGuided: extra.colorGuided,
    visibilityMode: row.visibility_mode,
    influenceSettings: extra.influenceSettings,
    audioStoragePath: row.audio_storage_path ?? undefined,
    audioPublicUrl: undefined, // resolve via hydrateSavedAuraAudioUrls() — bucket is private.
    hasUploadedAudio: auraHasUploadedAudio(row),
    audioFileName: row.audio_file_name ?? undefined,
    audioMimeType: row.audio_mime_type ?? undefined,
    audioSizeBytes: row.audio_size_bytes ?? undefined,
    audioDurationSeconds: row.audio_duration_seconds ?? undefined,
    keyConfidence: typeof extra.keyConfidence === "number" ? extra.keyConfidence : undefined,
    keyDetected: extra.keyDetected ?? undefined,
    audioIdentity: isAudioIdentity(extra.audioIdentity) ? extra.audioIdentity : undefined,
    songNote: extra.songNote || undefined,
    coreShape: readCoreShape({ coreShape: visual.coreShape ?? extra.coreShape }),
    visualStyle: readVisualStyle(visual),
    previousArtwork: extra.previousArtwork ? readArtworkBackup(extra.previousArtwork) : undefined,
    soundMeasurements: extra.soundMeasurements ?? undefined,
  };
}

/** Merge keys into an Aura's extra JSON without dropping the rest. */
export async function updateAuraExtra(id: string, patch: Record<string, unknown>) {
  const { data, error: readError } = await supabase
    .from("auras")
    .select("extra")
    .eq("id", id)
    .maybeSingle();
  if (readError) throw readError;
  if (!data) throw new Error("Aura not found");
  const current = (data.extra ?? {}) as Record<string, unknown>;
  const { error } = await supabase
    .from("auras")
    .update({ extra: { ...current, ...patch } as never })
    .eq("id", id);
  if (error) throw error;
}

export async function updateAuraVisibility(
  id: string,
  patch: { visibility_mode: VisibilityMode; artist_profile_id: string | null; public_artist_name: string | null; public_handle: string | null },
) {
  const { error } = await supabase.from("auras").update(patch).eq("id", id);
  if (error) throw error;
}

export async function updateAuraVibe(id: string, vibeDescription: string) {
  const { error } = await supabase
    .from("auras")
    .update({ vibe_description: vibeDescription })
    .eq("id", id);
  if (error) throw error;
}

// ------------- Auracles -------------

export async function saveAuracleToCloud(opts: {
  auracle: Auracle;
  userId: string;
  visibilityMode: VisibilityMode;
  artistProfileId: string | null;
  publicArtistName: string | null;
  publicHandle: string | null;
}) {
  const { auracle, userId, visibilityMode, artistProfileId, publicArtistName, publicHandle } = opts;
  const row = {
    id: auracle.id,
    user_id: userId,
    artist_profile_id: artistProfileId,
    visibility_mode: visibilityMode,
    title: auracle.title,
    description: auracle.description ?? null,
    project_type: auracle.projectType,
    aura_ids: auracle.auraIds,
    public_artist_name: publicArtistName,
    public_handle: publicHandle,
  };
  const { error } = await supabase.from("auracles").upsert(row);
  if (error) throw error;
}

export async function listMyAuracles(profileId: string) {
  const { data, error } = await supabase
    .from("auracles")
    .select("*")
    .eq("user_id", profileId)
    .order("created_at", { ascending: false });
  if (error) throw error;
  return data ?? [];
}

export async function deleteAuracleCloud(id: string) {
  const { error } = await supabase.from("auracles").delete().eq("id", id);
  if (error) throw error;
}

// ------------- Profile maintenance -------------

// Profiles are owner-read only; availability is checked through a security-definer
// RPC so no other user's row is ever exposed to the client.
export async function checkUsernameAvailable(username: string, _currentProfileId?: string) {
  const u = username.trim().toLowerCase();
  if (!u) return false;
  const { data, error } = await supabase.rpc("is_username_available", { _username: u });
  if (error) throw error;
  return data === true;
}
