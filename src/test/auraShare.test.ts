import { describe, expect, it } from "vitest";
import { canExposeFanSongUrl, fanSongShareUrl, isFanShareableStatus } from "@/lib/auraShare";
import { confirmAuraStatusUpdate } from "@/lib/auraStatus";

const SONG_URL = "https://auragram.example/aura/draft-song";

describe("fan song share URLs", () => {
  it("never treats a draft as fan-shareable", () => {
    expect(isFanShareableStatus("draft")).toBe(false);
    expect(canExposeFanSongUrl({ status: "draft", isOwner: true })).toBe(false);
    expect(fanSongShareUrl(SONG_URL, { status: "draft", isOwner: true })).toBeNull();
  });

  it("lets public and unlisted auras share a working song URL", () => {
    expect(fanSongShareUrl(SONG_URL, { status: "public", isOwner: true })).toBe(SONG_URL);
    expect(fanSongShareUrl(SONG_URL, { status: "unlisted", isOwner: false })).toBe(SONG_URL);
  });

  it("treats unknown or missing status as unshareable", () => {
    expect(canExposeFanSongUrl({ status: null, isOwner: true })).toBe(false);
    expect(canExposeFanSongUrl({ status: null, isOwner: false })).toBe(false);
    expect(fanSongShareUrl(SONG_URL, { status: undefined, isOwner: false })).toBeNull();
  });
});

describe("confirmed audience updates", () => {
  it("accepts a matching song id and saved status", () => {
    expect(confirmAuraStatusUpdate("song-1", "unlisted", { id: "song-1", status: "unlisted" })).toEqual({
      id: "song-1",
      status: "unlisted",
    });
  });

  it("rejects zero rows, mismatched ids, and unknown status", () => {
    expect(() => confirmAuraStatusUpdate("song-1", "public", null)).toThrow(/did not confirm/);
    expect(() =>
      confirmAuraStatusUpdate("song-1", "public", { id: "other", status: "public" }),
    ).toThrow(/did not confirm/);
    expect(() =>
      confirmAuraStatusUpdate("song-1", "public", { id: "song-1", status: "draft" }),
    ).toThrow(/did not confirm/);
    expect(() =>
      confirmAuraStatusUpdate("song-1", "public", { id: "song-1", status: "mystery" }),
    ).toThrow(/did not confirm/);
  });
});
