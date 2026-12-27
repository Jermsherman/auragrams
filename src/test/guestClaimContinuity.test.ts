/** @vitest-environment jsdom */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { saveTrack, type Track } from "@/lib/tracks";
import { getSavedAuras, saveAuraFromTrack } from "@/lib/farm";
import { setPendingAura, getPendingAura, clearPendingAura } from "@/lib/pendingAura";
import { persistReturnPath, resolveReturnPath } from "@/lib/authReturnPath";
import {
  CLAIM_INTENT_KEY,
  claimGuestAura,
  persistClaimIntent,
  readClaimIntent,
  shouldAttemptGuestClaim,
  wasAuraClaimed,
} from "@/lib/guestClaim";

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: () => ({
      select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null }) }) }),
      upsert: async () => ({ error: null }),
    }),
    auth: { getUser: async () => ({ data: { user: null } }) },
    storage: { from: () => ({ upload: async () => ({ error: null }), getPublicUrl: () => ({ data: { publicUrl: "" } }) }) },
    rpc: async () => ({ data: [], error: null }),
  },
}));

function guestTrack(over: Partial<Track> = {}): Track {
  return {
    id: "guest-aura-1",
    title: "Night Drive",
    artist: "Guest Artist",
    artistHandle: "guest",
    seed: 12,
    createdAt: 1,
    moods: ["Warm", "Tender"],
    palette: "dreamy",
    auraName: "Violet Hour",
    energy: 0.5,
    description: "desc",
    songNote: "Keep the late-night vocal.",
    coreShape: "heart",
    hasLocalAudio: true,
    ...over,
  };
}

function seedGuestAura(over: Partial<Track> = {}) {
  const track = guestTrack(over);
  saveTrack(track);
  saveAuraFromTrack(track);
  setPendingAura({ id: track.id, createdAt: Date.now() });
  persistClaimIntent(track.id);
  persistReturnPath(`/aura/${track.id}?claim=1`);
  return track;
}

describe("guest claim continuity and idempotency", () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });

  it("keeps claim intent and return path across email, verification, OAuth, and onboarding hops", () => {
    seedGuestAura();
    // Simulate leaving /auth for Google and landing back with no query string.
    expect(resolveReturnPath(undefined)).toBe("/aura/guest-aura-1?claim=1");
    expect(readClaimIntent()?.auraId).toBe("guest-aura-1");
    expect(shouldAttemptGuestClaim({ auraId: "guest-aura-1", signedIn: true })).toBe(true);
    // Query can also resume the claim if storage intent is present.
    expect(shouldAttemptGuestClaim({ auraId: "guest-aura-1", claimQuery: "1", signedIn: true })).toBe(true);
  });

  it("claims exactly one private track and preserves note, moods, and coreShape", async () => {
    const track = seedGuestAura();
    const savedRows: Array<{ id: string; songNote?: string; moodTags: string[]; coreShape?: string }> = [];
    const audio = new File(["abc"], "night.mp3", { type: "audio/mpeg" });

    const deps = {
      auraId: track.id,
      claimQuery: "1",
      signedIn: true,
      getTrack: (id: string) => (id === track.id ? track : null),
      getSaved: (id: string) => getSavedAuras().find((a) => a.id === id),
      recoverAudio: async () => audio,
      uploadAudio: async () => ({
        storagePath: "user/guest-aura-1/night.mp3",
        publicUrl: "",
        fileName: "night.mp3",
        mimeType: "audio/mpeg",
        sizeBytes: 3,
        durationSeconds: 12,
      }),
      saveToCloud: async (saved: { id: string; songNote?: string; moodTags: string[]; coreShape?: string }) => {
        savedRows.push(saved);
      },
    };

    const first = await claimGuestAura(deps);
    const second = await claimGuestAura(deps);
    expect(first.status).toBe("claimed");
    expect(second.status).toBe("skipped");
    expect(savedRows).toHaveLength(1);
    expect(savedRows[0]?.songNote).toBe("Keep the late-night vocal.");
    expect(savedRows[0]?.moodTags).toEqual(["Warm", "Tender"]);
    expect(savedRows[0]?.coreShape).toBe("heart");
    expect(getPendingAura()).toBeNull();
    expect(wasAuraClaimed(track.id)).toBe(true);
  });

  it("does not claim after cancel, and a later retry still produces one track", async () => {
    const track = seedGuestAura();
    expect(shouldAttemptGuestClaim({ auraId: track.id, claimQuery: "1", signedIn: false })).toBe(false);
    expect(getPendingAura()?.id).toBe(track.id);

    const savedRows: string[] = [];
    const result = await claimGuestAura({
      auraId: track.id,
      claimQuery: "1",
      signedIn: true,
      getTrack: () => track,
      getSaved: (id) => getSavedAuras().find((a) => a.id === id),
      recoverAudio: async () => new File(["abc"], "night.mp3", { type: "audio/mpeg" }),
      uploadAudio: async () => ({
        storagePath: "user/guest-aura-1/night.mp3",
        publicUrl: "",
        fileName: "night.mp3",
        mimeType: "audio/mpeg",
        sizeBytes: 3,
      }),
      saveToCloud: async (saved) => {
        savedRows.push(saved.id);
      },
    });
    expect(result.status).toBe("claimed");
    expect(savedRows).toEqual([track.id]);
  });

  it("expires a stale claim without duplicating or looping", async () => {
    const track = guestTrack();
    saveTrack(track);
    saveAuraFromTrack(track);
    setPendingAura({ id: track.id, createdAt: Date.now() - 73 * 60 * 60 * 1000 });
    localStorage.setItem(CLAIM_INTENT_KEY, JSON.stringify({ auraId: track.id, createdAt: Date.now() - 73 * 60 * 60 * 1000 }));
    expect(getPendingAura()).toBeNull();

    const savedRows: string[] = [];
    const result = await claimGuestAura({
      auraId: track.id,
      claimQuery: "1",
      signedIn: true,
      getTrack: () => track,
      getSaved: (id) => getSavedAuras().find((a) => a.id === id),
      recoverAudio: async () => null,
      saveToCloud: async (saved) => {
        savedRows.push(saved.id);
      },
    });
    expect(result).toEqual({ status: "skipped", reason: "expired" });
    expect(savedRows).toEqual([]);
  });

  it("survives refresh mid-flow and retries a failed claim without duplicating", async () => {
    const track = seedGuestAura();
    // Refresh: local track, farm row, pending pointer, and claim intent remain.
    expect(getPendingAura()?.id).toBe(track.id);
    expect(readClaimIntent()?.auraId).toBe(track.id);

    let attempts = 0;
    const savedRows: string[] = [];
    const deps = {
      auraId: track.id,
      claimQuery: "1" as const,
      signedIn: true,
      getTrack: () => track,
      getSaved: (id: string) => getSavedAuras().find((a) => a.id === id),
      recoverAudio: async () => new File(["abc"], "night.mp3", { type: "audio/mpeg" }),
      uploadAudio: async () => ({
        storagePath: "user/guest-aura-1/night.mp3",
        publicUrl: "",
        fileName: "night.mp3",
        mimeType: "audio/mpeg",
        sizeBytes: 3,
      }),
      saveToCloud: async (saved: { id: string }) => {
        attempts += 1;
        if (attempts === 1) throw new Error("temporary cloud error");
        savedRows.push(saved.id);
      },
    };

    const failed = await claimGuestAura(deps);
    expect(failed.status).toBe("failed");
    expect(getPendingAura()?.id).toBe(track.id);

    const retried = await claimGuestAura(deps);
    const again = await claimGuestAura(deps);
    expect(retried.status).toBe("claimed");
    expect(again.status).toBe("skipped");
    expect(savedRows).toEqual([track.id]);
  });

  it("does not claim a guest Aura the visitor never asked to save", () => {
    const track = guestTrack();
    saveTrack(track);
    saveAuraFromTrack(track);
    setPendingAura({ id: track.id, createdAt: Date.now() });
    expect(shouldAttemptGuestClaim({ auraId: track.id, signedIn: true })).toBe(false);
  });
});
