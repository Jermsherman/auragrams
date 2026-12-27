/** @vitest-environment jsdom */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { saveTrack, getTrack, type Track } from "@/lib/tracks";
import { getSavedAuras, saveAuraFromTrack } from "@/lib/farm";
import { mapAuraRowToSaved, type CloudAuraRow } from "@/lib/cloudAura";
import { applyAnalysisPreservingArtwork } from "@/lib/songResultLayers";
import { buildGuestClaimPayload } from "@/lib/guestClaim";
import {
  defaultOrbVisualStyle,
  defaultPlanetVisualStyle,
  legacyClientArtwork,
  lookNameFor,
  planetSettingsFromStyle,
  readVisualStyle,
  usesPlanetRenderer,
  visualStylePayload,
  vividPlanetPalette,
} from "@/lib/visualStyle";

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
    id: "aura-style-1",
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
    colors: {
      primary: "#111111",
      secondary: "#222222",
      accent: "#333333",
      shadow: "#000000",
      glow: "#111111",
      particle: "#222222",
      swatches: ["#111111", "#222222", "#333333"],
    },
    ...over,
  };
}

function cloudRow(over: Partial<CloudAuraRow> = {}): CloudAuraRow {
  return {
    id: "aura-style-1",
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
    audio_storage_path: "user-1/aura-style-1.mp3",
    audio_public_url: null,
    audio_file_name: "night.mp3",
    audio_mime_type: "audio/mpeg",
    audio_size_bytes: 12,
    audio_duration_seconds: 90,
    insight: null,
    created_at: new Date(1).toISOString(),
    updated_at: new Date(1).toISOString(),
    ...over,
  };
}

describe("versioned visual style", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("converts dreamy OKLCH stops when a planet has no saved colors", () => {
    const lifted = vividPlanetPalette(
      {
        primary: "oklch(0.92 0.04 270)",
        secondary: "oklch(0.84 0.1 285)",
        accent: "oklch(0.78 0.12 250)",
      },
      19,
    );
    expect(lifted.join("")).not.toMatch(/NaN/i);
    expect(lifted.every((c) => /^#[0-9a-f]{6}$/i.test(c))).toBe(true);
  });

  it("lifts the gray neutral palette into a vivid planet triad", () => {
    const lifted = vividPlanetPalette(
      { primary: "#4b5967", secondary: "#3f4b59", accent: "#736e70" },
      101,
    );
    expect(lifted).not.toEqual(["#4b5967", "#3f4b59", "#736e70"]);
    expect(lifted[0]).toMatch(/^#[0-9a-f]{6}$/i);
    const kept = vividPlanetPalette(
      { primary: "#ffc37c", secondary: "#fb507d", accent: "#7436b9" },
      41,
    );
    expect(kept[0].toLowerCase()).toBe("#ffc37c");
  });

  it("treats a missing version as the legacy renderer", () => {
    expect(readVisualStyle({ palette: "dreamy", seed: 12, coreShape: "sphere" })).toBeUndefined();
    expect(usesPlanetRenderer(undefined, "sphere")).toBe(false);
    expect(usesPlanetRenderer(readVisualStyle({ version: "planet-v9" }), "sphere")).toBe(false);
  });

  it("keeps heart and cube on the existing shape path even if a planet version is present", () => {
    const style = defaultPlanetVisualStyle({ seed: 12 });
    expect(usesPlanetRenderer(style, "heart")).toBe(false);
    expect(usesPlanetRenderer(style, "cube")).toBe(false);
    expect(usesPlanetRenderer(style, "sphere")).toBe(true);
  });

  it("does not restyle a legacy Aura when it is viewed or resaved", () => {
    saveTrack(baseTrack({ coreShape: "sphere" }));
    const viewed = getTrack("aura-style-1")!;
    expect(viewed.visualStyle).toBeUndefined();
    expect(usesPlanetRenderer(viewed.visualStyle, viewed.coreShape)).toBe(false);

    const farm = saveAuraFromTrack(viewed);
    expect(farm.visualStyle).toBeUndefined();
    expect(getSavedAuras()[0]?.visualStyle).toBeUndefined();
    expect(visualStylePayload(farm.visualStyle)).toEqual({});
    expect(mapAuraRowToSaved(cloudRow()).visualStyle).toBeUndefined();
  });

  it("keeps an older planet-v1 snapshot on the original defaults", () => {
    const style = readVisualStyle({
      version: "planet-v1",
      renderer: "planet-v1",
      seed: 41,
      surface: "marbled",
      ring: "orbit",
      glow: "haze",
      motion: "steady",
    });
    expect(style?.textureScale).toBe(1);
    expect(style?.contrast).toBe(1);
    expect(style?.textureShift).toBe(0);
    expect(style?.ringTilt).toBe(-0.345);
    expect(style?.planetScale).toBe(1);
    expect(style?.colors).toBeUndefined();
    expect(usesPlanetRenderer(style, "sphere")).toBe(true);
  });

  it("names the chosen look and keeps Orb off the planet renderer", () => {
    expect(lookNameFor(undefined, "sphere")).toBe("Orb");
    expect(lookNameFor(defaultOrbVisualStyle({ seed: 7 }), "sphere")).toBe("Orb");
    expect(lookNameFor(defaultPlanetVisualStyle({ seed: 7 }), "sphere")).toBe("Planet");
    expect(lookNameFor(defaultPlanetVisualStyle({ seed: 7 }), "heart")).toBe("Heart");
    expect(usesPlanetRenderer(defaultOrbVisualStyle({ seed: 7 }), "sphere")).toBe(false);
  });

  it("stores an Orb choice without dropping the planet settings", () => {
    const style = readVisualStyle({
      version: "orb-v1",
      renderer: "orb-v1",
      seed: 41,
      surface: "glassy",
      ring: "dust",
      glow: "aurora",
      motion: "calm",
      planetScale: 0.9,
      colors: ["#112233", "#445566", "#778899"],
    });
    expect(style?.version).toBe("orb-v1");
    expect(usesPlanetRenderer(style, "sphere")).toBe(false);
    expect(style?.surface).toBe("glassy");
    expect(style?.planetScale).toBe(0.9);
    expect(style?.colors).toEqual(["#112233", "#445566", "#778899"]);
    expect(visualStylePayload(style).version).toBe("orb-v1");
  });

  it("clamps planet customization and ignores bad colors", () => {
    const settings = planetSettingsFromStyle({
      version: "planet-v1",
      textureScale: 9,
      contrast: -2,
      textureShift: 1004.2,
      ringWidth: 0,
      planetScale: 4,
      spinDirection: -1,
      colors: ["nope", "#ffffff", "#000000"],
      glowColor: "#GGHHII",
    });
    expect(settings.textureScale).toBe(1.8);
    expect(settings.contrast).toBe(0.55);
    expect(settings.textureShift).toBe(999);
    expect(settings.ringWidth).toBe(0.4);
    expect(settings.planetScale).toBe(1.06);
    expect(settings.spinDirection).toBe(-1);
    expect(settings.colors).toBeUndefined();
    expect(settings.glowColor).toBeUndefined();
  });

  it("round-trips a new planet Aura and leaves older clients enough to draw", () => {
    const style = defaultPlanetVisualStyle({ seed: 41, palette: "dreamy" });
    saveTrack(baseTrack({ visualStyle: style, coreShape: "sphere" }));
    const stored = getTrack("aura-style-1")!;
    expect(stored.visualStyle?.version).toBe("planet-v1");
    expect(saveAuraFromTrack(stored).visualStyle?.surface).toBe("marbled");

    const mapped = mapAuraRowToSaved(
      cloudRow({
        visual_style: { palette: "dreamy", seed: 41, coreShape: "sphere", ...visualStylePayload(style) },
        color_palette: {
          primary: "#111111",
          secondary: "#222222",
          accent: "#333333",
          shadow: "#000000",
          glow: "#111111",
          particle: "#222222",
          swatches: ["#111111", "#222222", "#333333"],
        },
      }),
    );
    expect(mapped.visualStyle?.version).toBe("planet-v1");

    const older = legacyClientArtwork(mapped);
    expect(older.palette).toBe("dreamy");
    expect(older.seed).toBe(41);
    expect(older.coreShape).toBe("sphere");
    expect(older.colors).toBeTruthy();
  });

  it("preserves artwork, moods, and guest-claim fields across analysis and claim", () => {
    const style = defaultPlanetVisualStyle({ seed: 12, palette: "dreamy" });
    const track = baseTrack({ visualStyle: style, moods: ["Warm"], songNote: "Keep the vocal close." });
    const next = applyAnalysisPreservingArtwork(track, { musicalKey: "A minor" });
    expect(next.visualStyle?.version).toBe("planet-v1");
    expect(next.moods).toEqual(["Warm"]);
    expect(next.songNote).toBe("Keep the vocal close.");

    saveTrack(track);
    const saved = saveAuraFromTrack(getTrack(track.id)!);
    const claim = buildGuestClaimPayload(track, saved);
    expect(claim.saved.visualStyle?.version).toBe("planet-v1");
    expect(claim.moodTags).toEqual(["Warm"]);
    expect(claim.saved.audioStoragePath).toBeUndefined();
  });
});
