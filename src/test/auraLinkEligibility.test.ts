import { describe, expect, it } from "vitest";
import {
  assertAuraLinkPublishableContent,
  auraLinkPublishState,
  eligibleAuraLinkIds,
  featuredEligibleAuraId,
  publicAuraLinkSongSet,
  selectedDraftSongs,
  selectedUnlistedSongs,
  songsThatBecameUnlisted,
  unlistedConsentKey,
} from "@/lib/auraLinkEligibility";

const songs = [
  { id: "draft-1", status: "draft" as const },
  { id: "unlisted-1", status: "unlisted" as const },
  { id: "public-1", status: "public" as const },
  { id: "public-2", status: "public" as const },
];

describe("AuraLink public song eligibility", () => {
  it("blocks publishing a draft-only music AuraLink", () => {
    const state = auraLinkPublishState({
      mode: "auras",
      title: "Night Drive",
      selectedIds: ["draft-1"],
      songs,
      totalLinks: 0,
    });
    expect(state.canPublish).toBe(false);
    expect(state.eligibleIds).toEqual([]);
    expect(state.blockedReason).toMatch(/Draft songs stay private/);
  });

  it("makes mixed preview eligibility match the public song set", () => {
    const selected = ["draft-1", "public-1", "missing-1"];
    expect(eligibleAuraLinkIds(selected, songs)).toEqual(["public-1"]);
    expect(selectedDraftSongs(selected, songs).map((s) => s.id)).toEqual(["draft-1"]);
    expect(featuredEligibleAuraId("draft-1", ["public-1"])).toBe("public-1");
  });

  it("requires destination-scoped consent before publishing unlisted songs", () => {
    const blocked = auraLinkPublishState({
      mode: "auras",
      title: "Night Drive",
      selectedIds: ["unlisted-1"],
      songs,
      totalLinks: 0,
      destination: "page-a",
      unlistedConsents: [unlistedConsentKey("unlisted-1", "page-b")],
    });
    expect(selectedUnlistedSongs(["unlisted-1"], songs)).toHaveLength(1);
    expect(blocked.canPublish).toBe(false);
    expect(blocked.blockedReason).toMatch(/wider exposure/);

    const allowed = auraLinkPublishState({
      mode: "auras",
      title: "Night Drive",
      selectedIds: ["unlisted-1"],
      songs,
      totalLinks: 0,
      destination: "page-a",
      unlistedConsents: [unlistedConsentKey("unlisted-1", "page-a")],
    });
    expect(allowed.canPublish).toBe(true);
  });

  it("requires fresh consent after a listed song goes public to draft to unlisted", () => {
    const destination = "page-a";
    const afterDraft = songsThatBecameUnlisted(
      ["public-1"],
      [{ id: "public-1", status: "public" }],
      [{ id: "public-1", status: "draft" }],
    );
    expect(afterDraft).toEqual([]);

    const afterUnlisted = songsThatBecameUnlisted(
      ["public-1"],
      [{ id: "public-1", status: "draft" }],
      [{ id: "public-1", status: "unlisted" }],
    );
    expect(afterUnlisted).toEqual(["public-1"]);

    const becameUnlistedFromPublic = songsThatBecameUnlisted(
      ["public-1"],
      [{ id: "public-1", status: "public" }],
      [{ id: "public-1", status: "unlisted" }],
    );
    expect(becameUnlistedFromPublic).toEqual(["public-1"]);

    const staleConsent = auraLinkPublishState({
      mode: "auras",
      title: "Night Drive",
      selectedIds: ["public-1"],
      songs: [{ id: "public-1", status: "unlisted" }],
      totalLinks: 0,
      destination,
      unlistedConsents: [],
    });
    expect(staleConsent.canPublish).toBe(false);
  });

  it("excludes removed, revoked, and reverted-to-draft songs from the public set", () => {
    const selected = ["public-1", "draft-1", "gone-1"];
    const eligible = eligibleAuraLinkIds(selected, songs);
    expect(eligible).toEqual(["public-1"]);
    expect(eligible).not.toContain("draft-1");
    expect(eligible).not.toContain("gone-1");
  });

  it("still allows a mixed page that has streaming links even if the only song is a draft", () => {
    const state = auraLinkPublishState({
      mode: "mixed",
      title: "Links only",
      selectedIds: ["draft-1"],
      songs,
      totalLinks: 1,
    });
    expect(state.eligibleIds).toEqual([]);
    expect(state.canPublish).toBe(true);
  });

  it("matches builder preview song IDs, order, and featured song to a signed-out view", () => {
    const selected = ["public-2", "draft-1", "unlisted-1", "public-1"];
    const preview = publicAuraLinkSongSet(selected, songs, "draft-1");
    const signedOutSongs = songs.filter((song) => song.status === "public" || song.status === "unlisted");
    const signedOut = publicAuraLinkSongSet(selected, signedOutSongs, "draft-1");
    expect(preview.ids).toEqual(["public-2", "unlisted-1", "public-1"]);
    expect(preview.featuredId).toBe("public-2");
    expect(signedOut).toEqual(preview);
  });
});

describe("final filtered AuraLink content", () => {
  it("rejects an empty music page after the last eligible song is removed", () => {
    expect(() =>
      assertAuraLinkPublishableContent({
        mode: "auras",
        selectedAuraIds: [],
        streamingLinks: [],
      }),
    ).toThrow(/unlisted or public song/);
  });

  it("rejects an empty mixed page and allows a valid links-only page", () => {
    expect(() =>
      assertAuraLinkPublishableContent({
        mode: "mixed",
        selectedAuraIds: [],
        streamingLinks: [],
        socialLinks: [],
        customLinks: [],
      }),
    ).toThrow(/eligible song or link/);

    expect(() =>
      assertAuraLinkPublishableContent({
        mode: "streaming_links",
        selectedAuraIds: [],
        streamingLinks: [{ id: "spotify" }],
      }),
    ).not.toThrow();
  });

  it("keeps a featured song only when it remains eligible", () => {
    expect(featuredEligibleAuraId("gone-1", ["public-1", "public-2"])).toBe("public-1");
    expect(featuredEligibleAuraId("public-2", ["public-1", "public-2"])).toBe("public-2");
  });
});
