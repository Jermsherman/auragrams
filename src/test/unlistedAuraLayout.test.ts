import { describe, expect, it } from "vitest";
import {
  auraHasUploadedAudio,
  mapAuraRowToSaved,
  publicSafeAudioStoragePath,
  shouldRenderUploadedAuraView,
  type CloudAuraRow,
} from "@/lib/cloudAura";

function unlistedUploadRow(over: Partial<CloudAuraRow> = {}): CloudAuraRow {
  return {
    id: "aura-unlisted-1",
    user_id: "owner-1",
    artist_profile_id: null,
    visibility_mode: "username",
    status: "unlisted",
    is_anonymous: false,
    track_title: "Night Drive",
    source_type: "upload",
    platform_name: null,
    platform_url: null,
    embed_url: null,
    mood_tags: ["Warm", "Tender"],
    detected_key: null,
    pitch_center: null,
    energy_level: 0.5,
    aura_name: "Violet Hour",
    aura_description: "desc",
    vibe_description: null,
    color_palette: null,
    palette_name: "dreamy",
    visual_style: { palette: "dreamy", seed: 12, coreShape: "heart" },
    public_artist_name: "Guest Artist",
    public_handle: "guest",
    extra: { songNote: "Keep the late-night vocal.", coreShape: "heart" },
    audio_storage_path: null,
    audio_public_url: null,
    audio_file_name: "night.mp3",
    audio_mime_type: "audio/mpeg",
    audio_size_bytes: null,
    audio_duration_seconds: 12,
    insight: null,
    created_at: new Date(1).toISOString(),
    updated_at: new Date(1).toISOString(),
    ...over,
  };
}

describe("unlisted song view layout", () => {
  it("chooses the uploaded layout from safe source metadata without a private path", () => {
    const row = unlistedUploadRow();
    expect(row.audio_storage_path).toBeNull();
    expect(auraHasUploadedAudio(row)).toBe(true);
    expect(
      shouldRenderUploadedAuraView({
        hasLocalAudio: auraHasUploadedAudio(row),
        sourceType: row.source_type,
        audioFileName: row.audio_file_name,
      }),
    ).toBe(true);

    const saved = mapAuraRowToSaved(row);
    expect(saved.hasUploadedAudio).toBe(true);
    expect(saved.songNote).toBe("Keep the late-night vocal.");
    expect(saved.coreShape).toBe("heart");
    expect(saved.audioStoragePath).toBeUndefined();
    expect(JSON.stringify(saved)).not.toContain("auth-1/");
    expect(publicSafeAudioStoragePath(row, null)).toBeUndefined();
    expect(publicSafeAudioStoragePath({ ...row, audio_storage_path: "secret/path.mp3" }, null)).toBeUndefined();
  });

  it("keeps platform-link Auras on the non-upload layout", () => {
    const row = unlistedUploadRow({
      source_type: "platform_link",
      audio_file_name: null,
      audio_duration_seconds: null,
      audio_storage_path: null,
    });
    expect(auraHasUploadedAudio(row)).toBe(false);
    expect(
      shouldRenderUploadedAuraView({
        sourceType: row.source_type,
        audioFileName: row.audio_file_name,
      }),
    ).toBe(false);
  });
});
