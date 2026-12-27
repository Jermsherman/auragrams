import { describe, expect, it } from "vitest";
import {
  auraLinkIdsAfterDraft,
  auraLinkSongsAfterStatusChange,
  songsThatBecameUnlisted,
} from "@/lib/auraLinkEligibility";

describe("Public → Draft → Unlisted artist-page behavior", () => {
  it("hides a draft song, then keeps it off the old AuraLink until it is added again", () => {
    const selected = ["song-1", "song-2"];
    expect(
      auraLinkSongsAfterStatusChange(selected, [
        { id: "song-1", status: "public" },
        { id: "song-2", status: "public" },
      ]),
    ).toEqual(["song-1", "song-2"]);

    expect(
      auraLinkSongsAfterStatusChange(selected, [
        { id: "song-1", status: "draft" },
        { id: "song-2", status: "public" },
      ]),
    ).toEqual(["song-2"]);

    const afterDraft = auraLinkIdsAfterDraft(selected, "song-1");
    expect(afterDraft).toEqual(["song-2"]);

    expect(
      auraLinkSongsAfterStatusChange(afterDraft, [
        { id: "song-1", status: "unlisted" },
        { id: "song-2", status: "public" },
      ]),
    ).toEqual(["song-2"]);
    expect(afterDraft).not.toContain("song-1");
  });

  it("requires fresh unlisted approval after a draft hop", () => {
    expect(
      songsThatBecameUnlisted(
        ["song-1"],
        [{ id: "song-1", status: "draft" }],
        [{ id: "song-1", status: "unlisted" }],
      ),
    ).toEqual(["song-1"]);
  });

  it("documents the remaining public-page gap if a draft song is left on the AuraLink", () => {
    const stillListed = ["song-1"];
    expect(
      auraLinkSongsAfterStatusChange(stillListed, [{ id: "song-1", status: "unlisted" }]),
    ).toEqual(["song-1"]);
  });
});
