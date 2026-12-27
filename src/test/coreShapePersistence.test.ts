/** @vitest-environment jsdom */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { saveTrack, getTrack, type Track } from "@/lib/tracks";
import { saveAuraFromTrack, getSavedAuras } from "@/lib/farm";
import { mapAuraRowToSaved, type CloudAuraRow } from "@/lib/cloudAura";
import {
  cancelCoreShapeEdit,
  commitCoreShapeEdit,
  publishedFarmCoreShape,
} from "@/lib/coreShapeEdit";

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

function baseTrack(over: Partial<Track> = {}): Track {
  return {
    id: "aura-core-1",
    title: "Night Drive",
    artist: "Test Artist",
    artistHandle: "test",
    seed: 12,
    createdAt: 1,
    moods: ["Warm"],
    palette: "dreamy",
    auraName: "Violet Hour",
    energy: 0.5,
    description: "desc",
    ...over,
  };
}

function cloudRow(over: Partial<CloudAuraRow> = {}): CloudAuraRow {
  return {
    id: "aura-core-1",
    user_id: "user-1",
    artist_profile_id: null,
    visibility_mode: "artist",
    status: "draft",
    is_anonymous: false,
    track_title: "Night Drive",
    source_type: "upload",
    platform_name: null,
    platform_url: null,
    embed_url: null,
    mood_tags: ["Warm"],
    detected_key: null,
    pitch_center: null,
    energy_level: 0.5,
    aura_name: "Violet Hour",
    aura_description: "desc",
    vibe_description: null,
    color_palette: null,
    palette_name: "dreamy",
    visual_style: { palette: "dreamy", seed: 12 },
    public_artist_name: "Test Artist",
    public_handle: "test",
    extra: {},
    audio_storage_path: null,
    audio_public_url: null,
    audio_file_name: null,
    audio_mime_type: null,
    audio_size_bytes: null,
    audio_duration_seconds: null,
    insight: null,
    created_at: new Date(1).toISOString(),
    updated_at: new Date(1).toISOString(),
    ...over,
  };
}

describe("coreShape persistence", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("round-trips coreShape through local tracks and farm, defaulting legacy rows to sphere", () => {
    saveTrack(baseTrack());
    expect(getTrack("aura-core-1")?.coreShape).toBe("sphere");

    saveTrack(baseTrack({ coreShape: "heart" }));
    expect(getTrack("aura-core-1")?.coreShape).toBe("heart");

    const farm = saveAuraFromTrack(getTrack("aura-core-1")!);
    expect(farm.coreShape).toBe("heart");
    expect(getSavedAuras()[0]?.coreShape).toBe("heart");

    localStorage.setItem(
      "auragram_farm_auras",
      JSON.stringify({
        legacy: { ...farm, id: "legacy", coreShape: undefined },
      }),
    );
    expect(getSavedAuras()[0]?.coreShape).toBe("sphere");
  });

  it("maps cloud visual_style/extra coreShape and treats missing values as sphere", () => {
    expect(mapAuraRowToSaved(cloudRow()).coreShape).toBe("sphere");
    expect(
      mapAuraRowToSaved(cloudRow({ visual_style: { palette: "dreamy", seed: 12, coreShape: "cube" } }))
        .coreShape,
    ).toBe("cube");
    expect(mapAuraRowToSaved(cloudRow({ extra: { coreShape: "heart" } })).coreShape).toBe("heart");
    expect(
      mapAuraRowToSaved(cloudRow({ visual_style: { coreShape: "pyramid" }, extra: { coreShape: "nope" } }))
        .coreShape,
    ).toBe("sphere");
  });

  it("restores the previous saved shape on Cancel", () => {
    saveTrack(baseTrack({ coreShape: "cube" }));
    const published = getTrack("aura-core-1")!;
    const draft = "heart";
    expect(draft).not.toBe(published.coreShape);
    expect(cancelCoreShapeEdit(published)).toBe("cube");
    expect(getTrack("aura-core-1")?.coreShape).toBe("cube");
  });

  it("keeps a failed save available for retry without mutating the published Aura", async () => {
    saveTrack(baseTrack({ coreShape: "sphere" }));
    saveAuraFromTrack(getTrack("aura-core-1")!);
    const published = getTrack("aura-core-1")!;

    const failed = await commitCoreShapeEdit({
      track: published,
      draft: { coreShape: "heart" },
      persistCloud: async () => {
        throw new Error("cloud down");
      },
    });

    expect(failed.ok).toBe(false);
    if (!failed.ok) expect(failed.draft.coreShape).toBe("heart");
    expect(getTrack("aura-core-1")?.coreShape).toBe("sphere");
    expect(publishedFarmCoreShape("aura-core-1")).toBe("sphere");

    const retried = await commitCoreShapeEdit({
      track: published,
      draft: { coreShape: "heart" },
    });
    expect(retried.ok).toBe(true);
    expect(getTrack("aura-core-1")?.coreShape).toBe("heart");
    expect(publishedFarmCoreShape("aura-core-1")).toBe("heart");
  });
});
