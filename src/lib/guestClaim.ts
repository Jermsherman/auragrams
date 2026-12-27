// Guest Aura claim continuity. The pending track already lives in local
// storage / IndexedDB; this module keeps the claim intent, lock, and
// idempotent save so auth hops cannot drop or duplicate it.

import { persistReturnPath } from "./authReturnPath";
import { getPendingAura, clearPendingAura } from "./pendingAura";
import { normalizeCoreShape, type CoreShape } from "./coreShape";
import { persistDurableAudioLocally, type SavedAura } from "./farm";
import { getTrack, saveTrack, type Track } from "./tracks";

export const CLAIM_INTENT_KEY = "auragram_pending_claim";
export const CLAIM_LOCK_KEY = "auragram_claim_lock";
export const CLAIMED_AURAS_KEY = "auragram_claimed_auras";

const CLAIM_TTL_MS = 72 * 60 * 60 * 1000;
const LOCK_TTL_MS = 90 * 1000;

export type ClaimIntent = {
  auraId: string;
  createdAt: number;
};

export type ClaimLock = {
  auraId: string;
  startedAt: number;
};

export type GuestClaimPayload = {
  saved: SavedAura;
  songNote?: string;
  moodTags: string[];
  coreShape: CoreShape;
};

export type GuestClaimResult =
  | { status: "claimed"; payload: GuestClaimPayload }
  | { status: "skipped"; reason: "not-pending" | "expired" | "already-claimed" | "in-flight" | "missing-local" }
  | { status: "failed"; reason: string };

function canUseStorage(): boolean {
  return typeof window !== "undefined";
}

export function guestClaimReturnPath(auraId: string): string {
  return `/aura/${auraId}?claim=1`;
}

export function persistClaimIntent(auraId: string): ClaimIntent {
  const intent: ClaimIntent = { auraId, createdAt: Date.now() };
  persistReturnPath(guestClaimReturnPath(auraId));
  if (!canUseStorage()) return intent;
  try {
    localStorage.setItem(CLAIM_INTENT_KEY, JSON.stringify(intent));
  } catch {
    /* noop */
  }
  return intent;
}

export function readClaimIntent(): ClaimIntent | null {
  if (!canUseStorage()) return null;
  try {
    const raw = localStorage.getItem(CLAIM_INTENT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ClaimIntent;
    if (!parsed?.auraId || !parsed.createdAt || Date.now() - parsed.createdAt > CLAIM_TTL_MS) {
      localStorage.removeItem(CLAIM_INTENT_KEY);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function clearClaimIntent() {
  if (!canUseStorage()) return;
  try {
    localStorage.removeItem(CLAIM_INTENT_KEY);
  } catch {
    /* noop */
  }
}

export function readClaimedAuraIds(): string[] {
  if (!canUseStorage()) return [];
  try {
    const raw = localStorage.getItem(CLAIMED_AURAS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as string[];
    return Array.isArray(parsed) ? parsed.filter((id) => typeof id === "string") : [];
  } catch {
    return [];
  }
}

export function markAuraClaimed(auraId: string) {
  if (!canUseStorage()) return;
  try {
    const next = Array.from(new Set([...readClaimedAuraIds(), auraId]));
    localStorage.setItem(CLAIMED_AURAS_KEY, JSON.stringify(next));
  } catch {
    /* noop */
  }
}

export function wasAuraClaimed(auraId: string): boolean {
  return readClaimedAuraIds().includes(auraId);
}

function readLock(): ClaimLock | null {
  if (!canUseStorage()) return null;
  try {
    const raw = localStorage.getItem(CLAIM_LOCK_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ClaimLock;
    if (!parsed?.auraId || !parsed.startedAt || Date.now() - parsed.startedAt > LOCK_TTL_MS) {
      localStorage.removeItem(CLAIM_LOCK_KEY);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function acquireClaimLock(auraId: string): boolean {
  const existing = readLock();
  if (existing) return false;
  if (!canUseStorage()) return true;
  try {
    localStorage.setItem(CLAIM_LOCK_KEY, JSON.stringify({ auraId, startedAt: Date.now() } satisfies ClaimLock));
    const confirmed = readLock();
    return confirmed?.auraId === auraId;
  } catch {
    return true;
  }
}

export function releaseClaimLock(auraId?: string) {
  if (!canUseStorage()) return;
  try {
    const existing = readLock();
    if (!auraId || !existing || existing.auraId === auraId) {
      localStorage.removeItem(CLAIM_LOCK_KEY);
    }
  } catch {
    /* noop */
  }
}

export function shouldAttemptGuestClaim(opts: {
  auraId: string;
  claimQuery?: string | null;
  signedIn: boolean;
}): boolean {
  if (!opts.signedIn) return false;
  if (wasAuraClaimed(opts.auraId)) return false;
  const pending = getPendingAura();
  if (!pending || pending.id !== opts.auraId) return false;
  if (opts.claimQuery === "1") return true;
  return readClaimIntent()?.auraId === opts.auraId;
}

function persistClaimedAudioLocally(auraId: string, saved: SavedAura) {
  const audio = {
    audioStoragePath: saved.audioStoragePath,
    audioPublicUrl: saved.audioPublicUrl,
    audioFileName: saved.audioFileName,
    audioMimeType: saved.audioMimeType,
    audioSizeBytes: saved.audioSizeBytes,
    audioDurationSeconds: saved.audioDurationSeconds,
  };
  const track = getTrack(auraId);
  if (track) {
    saveTrack({
      ...track,
      ...(audio.audioStoragePath ? { audioStoragePath: audio.audioStoragePath } : {}),
      ...(audio.audioPublicUrl ? { audioPublicUrl: audio.audioPublicUrl } : {}),
      ...(audio.audioFileName ? { audioFileName: audio.audioFileName } : {}),
      ...(audio.audioMimeType ? { audioMimeType: audio.audioMimeType } : {}),
      ...(typeof audio.audioSizeBytes === "number" ? { audioSizeBytes: audio.audioSizeBytes } : {}),
      ...(typeof audio.audioDurationSeconds === "number"
        ? { audioDurationSeconds: audio.audioDurationSeconds }
        : {}),
    });
  }
  persistDurableAudioLocally(auraId, audio);
}

export function buildGuestClaimPayload(track: Track, saved: SavedAura): GuestClaimPayload {
  const coreShape = normalizeCoreShape(track.coreShape ?? saved.coreShape);
  const songNote = track.songNote ?? saved.songNote;
  const moodTags = (saved.moodTags?.length ? saved.moodTags : track.moods) ?? [];
  return {
    saved: {
      ...saved,
      moodTags,
      songNote,
      coreShape,
      visualStyle: track.visualStyle ?? saved.visualStyle,
      previousArtwork: track.previousArtwork ?? saved.previousArtwork,
      audioIdentity: track.audioIdentity ?? saved.audioIdentity,
    },
    songNote,
    moodTags,
    coreShape,
  };
}

export type ClaimGuestAuraDeps = {
  auraId: string;
  claimQuery?: string | null;
  signedIn: boolean;
  getTrack: (id: string) => Track | null;
  getSaved: (id: string) => SavedAura | undefined;
  recoverAudio: (id: string) => Promise<File | null>;
  uploadAudio?: (file: File, track: Track) => Promise<{
    storagePath: string;
    publicUrl: string;
    fileName: string;
    mimeType: string;
    sizeBytes: number;
    durationSeconds?: number | null;
  }>;
  saveToCloud: (saved: SavedAura) => Promise<void>;
  clearAudio?: (id: string) => Promise<void>;
};

export async function claimGuestAura(deps: ClaimGuestAuraDeps): Promise<GuestClaimResult> {
  const pending = getPendingAura();
  if (!pending) {
    const intent = readClaimIntent();
    if (intent?.auraId === deps.auraId || deps.claimQuery === "1") {
      clearClaimIntent();
      return { status: "skipped", reason: wasAuraClaimed(deps.auraId) ? "already-claimed" : "expired" };
    }
    return { status: "skipped", reason: "not-pending" };
  }
  if (pending.id !== deps.auraId) return { status: "skipped", reason: "not-pending" };
  if (!shouldAttemptGuestClaim({ auraId: deps.auraId, claimQuery: deps.claimQuery, signedIn: deps.signedIn })) {
    if (wasAuraClaimed(deps.auraId)) return { status: "skipped", reason: "already-claimed" };
    return { status: "skipped", reason: "not-pending" };
  }
  if (wasAuraClaimed(deps.auraId)) return { status: "skipped", reason: "already-claimed" };
  if (!acquireClaimLock(deps.auraId)) return { status: "skipped", reason: "in-flight" };

  try {
    const track = deps.getTrack(deps.auraId);
    const saved = deps.getSaved(deps.auraId);
    if (!track || !saved) {
      releaseClaimLock(deps.auraId);
      return { status: "skipped", reason: "missing-local" };
    }

    const payload = buildGuestClaimPayload(track, saved);
    let file: File | null = null;
    try {
      file = await deps.recoverAudio(deps.auraId);
    } catch {
      file = null;
    }

    let enriched = payload.saved;
    if (file && deps.uploadAudio) {
      const uploaded = await deps.uploadAudio(file, track);
      enriched = {
        ...enriched,
        audioStoragePath: uploaded.storagePath,
        audioPublicUrl: uploaded.publicUrl,
        audioFileName: uploaded.fileName,
        audioMimeType: uploaded.mimeType,
        audioSizeBytes: uploaded.sizeBytes,
        audioDurationSeconds: uploaded.durationSeconds ?? undefined,
      };
    } else if (track.hasLocalAudio && !saved.audioStoragePath && !file) {
      releaseClaimLock(deps.auraId);
      return { status: "failed", reason: "Could not recover the guest audio file. Please re-upload before saving." };
    }

    await deps.saveToCloud(enriched);
    persistClaimedAudioLocally(deps.auraId, enriched);
    markAuraClaimed(deps.auraId);
    clearPendingAura();
    clearClaimIntent();
    await deps.clearAudio?.(deps.auraId).catch(() => {});
    releaseClaimLock(deps.auraId);
    return { status: "claimed", payload: { ...payload, saved: enriched } };
  } catch (error) {
    releaseClaimLock(deps.auraId);
    const reason = error instanceof Error ? error.message : "Could not save your Aura. Please try again.";
    return { status: "failed", reason };
  }
}
