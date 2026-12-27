import { describe, expect, it } from "vitest";
import { canExposeFanSongUrl, fanSongShareUrl, isFanShareableStatus } from "@/lib/auraShare";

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

  it("keeps owners private until status is known", () => {
    expect(canExposeFanSongUrl({ status: null, isOwner: true })).toBe(false);
    expect(canExposeFanSongUrl({ status: null, isOwner: false })).toBe(true);
  });
});
