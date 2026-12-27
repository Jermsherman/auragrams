import { describe, expect, it } from "vitest";
import {
  auraLinkPublishState,
  eligibleAuraLinkIds,
  featuredEligibleAuraId,
  selectedDraftSongs,
  selectedUnlistedSongs,
} from "@/lib/auraLinkEligibility";

const songs = [
  { id: "draft-1", status: "draft" as const },
  { id: "unlisted-1", status: "unlisted" as const },
  { id: "public-1", status: "public" as const },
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

  it("requires an explicit warning acknowledgement before publishing unlisted songs", () => {
    const blocked = auraLinkPublishState({
      mode: "auras",
      title: "Night Drive",
      selectedIds: ["unlisted-1"],
      songs,
      totalLinks: 0,
      unlistedAcknowledged: false,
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
      unlistedAcknowledged: true,
    });
    expect(allowed.canPublish).toBe(true);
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
});
