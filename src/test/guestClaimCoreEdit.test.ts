/** @vitest-environment jsdom */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { saveTrack, getTrack, type Track } from "@/lib/tracks";
import { getSavedAura, getSavedAuras, saveAuraFromTrack, savedAuraFromTrack } from "@/lib/farm";
import { setPendingAura } from "@/lib/pendingAura";
import { persistClaimIntent, claimGuestAura } from "@/lib/guestClaim";
import { persistReturnPath } from "@/lib/authReturnPath";
import { resolveCloudAudioFields, saveAuraToCloud } from "@/lib/cloudAura";
import { commitCoreShapeEdit } from "@/lib/coreShapeEdit";

const cloud = {
  rows: new Map<string, Record<string, unknown>>(),
  lastWrite: null as Record<string, unknown> | null,
};

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: () => {
      const filters: Record<string, unknown> = {};
      const api: Record<string, unknown> = {};
      const chain = () => api;
      api.select = chain;
      api.eq = (key: string, value: unknown) => {
        filters[key] = value;
        return api;
      };
      api.maybeSingle = async () => {
        const row = cloud.rows.get(String(filters.id)) ?? null;
        return { data: row, error: null };
      };
      api.update = (patch: Record<string, unknown>) => {
        cloud.lastWrite = patch;
        const id = String(filters.id ?? patch.id ?? "");
        const current = cloud.rows.get(id) ?? { id };
        cloud.rows.set(id, { ...current, ...patch });
        return {
          eq: (key: string, value: unknown) => {
            filters[key] = value;
            const nextId = String(value);
            const existing = cloud.rows.get(nextId) ?? { id: nextId };
            cloud.rows.set(nextId, { ...existing, ...patch });
            return Promise.resolve({ error: null });
          },
        };
      };
      api.upsert = async (row: Record<string, unknown>) => {
        cloud.lastWrite = row;
        cloud.rows.set(String(row.id), { ...(cloud.rows.get(String(row.id)) ?? {}), ...row });
        return { error: null };
      };
      return api;
    },
    auth: { getUser: async () => ({ data: { user: { id: "auth-1" } } }) },
    storage: {
      from: () => ({
        upload: async () => ({ error: null }),
        getPublicUrl: () => ({ data: { publicUrl: "" } }),
      }),
    },
    rpc: async () => ({ data: [], error: null }),
  },
}));

vi.mock("@/lib/auraInsight.functions", () => ({
  generateAuraInsight: async () => ({ insight: null, cached: true }),
}));

const AUDIO_PATH = "auth-1/guest-aura-1/night.mp3";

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
    sourceType: "upload",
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

async function claimHeartAura() {
  const track = seedGuestAura();
  const result = await claimGuestAura({
    auraId: track.id,
    claimQuery: "1",
    signedIn: true,
    getTrack: (id) => getTrack(id),
    getSaved: (id) => getSavedAuras().find((a) => a.id === id),
    recoverAudio: async () => new File(["abc"], "night.mp3", { type: "audio/mpeg" }),
    uploadAudio: async () => ({
      storagePath: AUDIO_PATH,
      publicUrl: "",
      fileName: "night.mp3",
      mimeType: "audio/mpeg",
      sizeBytes: 3,
      durationSeconds: 12,
    }),
    saveToCloud: async (saved) => {
      cloud.rows.set(saved.id, {
        id: saved.id,
        audio_storage_path: saved.audioStoragePath ?? null,
        audio_file_name: saved.audioFileName ?? null,
        audio_mime_type: saved.audioMimeType ?? null,
        audio_size_bytes: saved.audioSizeBytes ?? null,
        audio_duration_seconds: saved.audioDurationSeconds ?? null,
        mood_tags: saved.moodTags,
        extra: { songNote: saved.songNote, coreShape: saved.coreShape },
        visual_style: { coreShape: saved.coreShape },
        status: "draft",
        visibility_mode: "username",
      });
    },
  });
  return { track, result };
}

describe("guest claim save-path preservation", () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    cloud.rows = new Map();
    cloud.lastWrite = null;
  });

  it("keeps the song attached after claim and a Heart → Cube edit", async () => {
    const { track, result } = await claimHeartAura();
    expect(result.status).toBe("claimed");
    expect(getTrack(track.id)?.audioStoragePath).toBe(AUDIO_PATH);
    expect(getSavedAura(track.id)?.audioStoragePath).toBe(AUDIO_PATH);
    expect(getTrack(track.id)?.songNote).toBe("Keep the late-night vocal.");
    expect(getTrack(track.id)?.moods).toEqual(["Warm", "Tender"]);

    const local = getTrack(track.id)!;
    const edited = await commitCoreShapeEdit({
      track: { ...local, coreShape: "cube" },
      draft: { coreShape: "cube" },
      persistCloud: async (next) => {
        const saved = savedAuraFromTrack(next);
        await saveAuraToCloud({
          saved: {
            ...saved,
            audioStoragePath: next.audioStoragePath ?? getSavedAura(next.id)?.audioStoragePath,
            songNote: next.songNote,
            moodTags: next.moods,
            coreShape: next.coreShape,
          },
          userId: "profile-1",
          visibilityMode: "username",
          artistProfileId: null,
          publicArtistName: "Guest Artist",
          publicHandle: "guest",
        });
      },
    });

    expect(edited.ok).toBe(true);
    expect(cloud.lastWrite?.audio_storage_path).not.toBeNull();
    expect(cloud.lastWrite?.audio_storage_path ?? AUDIO_PATH).toBe(AUDIO_PATH);
    expect(cloud.rows.get(track.id)?.audio_storage_path).toBe(AUDIO_PATH);
    expect(getTrack(track.id)?.id).toBe(track.id);
    expect(getTrack(track.id)?.coreShape).toBe("cube");
    expect(getTrack(track.id)?.songNote).toBe("Keep the late-night vocal.");
    expect(getTrack(track.id)?.moods).toEqual(["Warm", "Tender"]);
    expect((cloud.rows.get(track.id)?.extra as { songNote?: string } | undefined)?.songNote).toBe(
      "Keep the late-night vocal.",
    );
  });

  it("does not clobber cloud audio when a stale local record is missing the path", async () => {
    const { track } = await claimHeartAura();
    saveTrack({ ...getTrack(track.id)!, audioStoragePath: undefined, coreShape: "heart" });
    saveAuraFromTrack({ ...getTrack(track.id)!, audioStoragePath: undefined });
    expect(getTrack(track.id)?.audioStoragePath).toBeUndefined();

    const stale = getTrack(track.id)!;
    await saveAuraToCloud({
      saved: {
        ...savedAuraFromTrack({ ...stale, moods: ["Warm", "Tender", "Night"] }),
        audioStoragePath: stale.audioStoragePath,
        moodTags: ["Warm", "Tender", "Night"],
        songNote: stale.songNote,
        coreShape: "heart",
      },
      userId: "profile-1",
      visibilityMode: "username",
      artistProfileId: null,
      publicArtistName: "Guest Artist",
      publicHandle: "guest",
    });

    expect(cloud.lastWrite).toBeTruthy();
    expect(Object.prototype.hasOwnProperty.call(cloud.lastWrite, "audio_storage_path")).toBe(false);
    expect(cloud.lastWrite?.audio_storage_path).not.toBeNull();
    expect(cloud.rows.get(track.id)?.audio_storage_path).toBe(AUDIO_PATH);
    expect(cloud.rows.get(track.id)?.visibility_mode).toBe("username");
    expect((cloud.rows.get(track.id)?.extra as { songNote?: string }).songNote).toBe(
      "Keep the late-night vocal.",
    );
    expect(cloud.rows.get(track.id)?.mood_tags).toEqual(["Warm", "Tender", "Night"]);
    expect((cloud.rows.get(track.id)?.extra as { coreShape?: string }).coreShape).toBe("heart");
  });

  it("clears audio only when explicitly requested, and a failed save stays retryable", async () => {
    const cleared = resolveCloudAudioFields({
      saved: { audioStoragePath: undefined },
      existing: { audio_storage_path: AUDIO_PATH },
      clearAudio: true,
      isUpdate: true,
    });
    expect(cleared.audio_storage_path).toBeNull();

    const preserved = resolveCloudAudioFields({
      saved: { audioStoragePath: undefined },
      existing: { audio_storage_path: AUDIO_PATH },
      isUpdate: true,
    });
    expect(preserved.audio_storage_path).toBeUndefined();
    expect(Object.prototype.hasOwnProperty.call(preserved, "audio_storage_path")).toBe(false);

    const track = guestTrack({ coreShape: "heart", audioStoragePath: AUDIO_PATH });
    saveTrack(track);
    saveAuraFromTrack(track);
    const failed = await commitCoreShapeEdit({
      track,
      draft: { coreShape: "cube" },
      persistCloud: async () => {
        throw new Error("cloud down");
      },
    });
    expect(failed.ok).toBe(false);
    if (!failed.ok) expect(failed.draft.coreShape).toBe("cube");
    expect(getTrack(track.id)?.coreShape).toBe("heart");
    expect(getSavedAura(track.id)?.coreShape).toBe("heart");
    expect(getSavedAura(track.id)?.audioStoragePath).toBe(AUDIO_PATH);
  });
});
