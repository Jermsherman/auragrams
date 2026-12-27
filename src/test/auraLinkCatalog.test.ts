import { describe, expect, it } from "vitest";
import { DEFAULT_SECTION_ORDER, LINKS_FIRST_SECTION_ORDER } from "@/lib/auralink";
import {
  artistMonogram,
  catalogAuraEntries,
  fanPreviewSongSet,
  featuredCatalogAura,
  hasDistinctProfileImage,
  isMusicFirstSectionOrder,
  pickPrimaryPublicAuraLink,
  resolveSectionOrder,
  sectionOrderForMusicFirst,
} from "@/lib/auraLinkCatalog";
import type { AuraLinkPage } from "@/lib/auralink";
import type { SavedAura } from "@/lib/farm";

function page(over: Partial<AuraLinkPage> = {}): AuraLinkPage {
  return {
    id: "page-1",
    createdAt: 1,
    updatedAt: 2,
    title: "Night Drive",
    artistName: "Lumen",
    handleSlug: "lumen",
    mode: "mixed",
    selectedAuraIds: ["song-1", "song-2"],
    featuredAuraId: "song-2",
    streamingLinks: [],
    socialLinks: [],
    customLinks: [],
    theme: "midnight",
    visibility: "public",
    userId: "artist-1",
    ...over,
  };
}

function aura(id: string, over: Partial<SavedAura> = {}): SavedAura {
  return {
    id,
    createdAt: 1,
    trackTitle: id,
    artistName: "Lumen",
    artistHandle: "lumen",
    sourceType: "upload",
    moodTags: [],
    auraName: id,
    auraDescription: "",
    energyLevel: 0.5,
    palette: "dreamy",
    seed: 1,
    status: "public",
    ...over,
  };
}

describe("AuraLink catalog helpers", () => {
  it("defaults new pages to music-first and legacy pages to links-first", () => {
    expect(DEFAULT_SECTION_ORDER.indexOf("auras")).toBeLessThan(
      DEFAULT_SECTION_ORDER.indexOf("streaming"),
    );
    expect(resolveSectionOrder("midnight")).toEqual(LINKS_FIRST_SECTION_ORDER);
    expect(isMusicFirstSectionOrder(undefined)).toBe(false);
    expect(isMusicFirstSectionOrder(DEFAULT_SECTION_ORDER)).toBe(true);
    expect(isMusicFirstSectionOrder(LINKS_FIRST_SECTION_ORDER)).toBe(false);
    expect(sectionOrderForMusicFirst(false)).toEqual(LINKS_FIRST_SECTION_ORDER);
    expect(sectionOrderForMusicFirst(true)).toEqual(DEFAULT_SECTION_ORDER);
  });

  it("keeps a featured hero even when the catalog has two or more songs", () => {
    const songs = [aura("song-1"), aura("song-2", { coreShape: "heart" })];
    const featured = featuredCatalogAura(page(), songs);
    expect(featured?.id).toBe("song-2");
    expect(catalogAuraEntries(page(), songs)).toHaveLength(2);
  });

  it("uses a monogram when no distinct artist avatar is set", () => {
    expect(hasDistinctProfileImage(undefined)).toBe(false);
    expect(hasDistinctProfileImage("")).toBe(false);
    expect(artistMonogram("Lumen Park")).toBe("LP");
    expect(artistMonogram("Nova")).toBe("N");
  });

  it("picks the newest public AuraLink as the artist primary page", () => {
    const older = page({ id: "old", updatedAt: 10, visibility: "public", handleSlug: "old" });
    const newerUnlisted = page({
      id: "unlisted",
      updatedAt: 30,
      visibility: "unlisted",
      handleSlug: "hidden",
    });
    const newerPublic = page({ id: "new", updatedAt: 20, visibility: "public", handleSlug: "new" });
    expect(pickPrimaryPublicAuraLink([older, newerUnlisted, newerPublic], "artist-1")?.id).toBe("new");
  });

  it("does not pick an unlisted-only AuraLink as the public artist page", () => {
    const unlisted = page({
      id: "hidden",
      visibility: "unlisted",
      handleSlug: "hidden",
      updatedAt: 40,
    });
    expect(pickPrimaryPublicAuraLink([unlisted], "artist-1")).toBeNull();
  });

  it("makes fan preview eligibility match signed-out AuraLink songs", () => {
    const preview = fanPreviewSongSet(
      { selectedAuraIds: ["draft-1", "public-1", "unlisted-1"], featuredAuraId: "draft-1" },
      [
        { id: "draft-1", status: "draft" },
        { id: "public-1", status: "public" },
        { id: "unlisted-1", status: "unlisted" },
      ],
    );
    expect(preview.ids).toEqual(["public-1", "unlisted-1"]);
    expect(preview.featuredId).toBe("public-1");
  });
});
