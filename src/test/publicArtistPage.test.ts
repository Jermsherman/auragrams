import { describe, expect, it, vi, beforeEach } from "vitest";
import {
  resolvePublicArtistPageSlugForAura,
  selectConfirmedPublicArtistPage,
} from "@/lib/publicArtistPage";
import { pickPrimaryPublicAuraLink } from "@/lib/auraLinkCatalog";
import type { AuraLinkPage } from "@/lib/auralink";

const from = vi.fn();

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: (...args: unknown[]) => from(...args),
  },
}));

function page(over: Partial<AuraLinkPage> = {}): AuraLinkPage {
  return {
    id: "page-1",
    userId: "artist-1",
    createdAt: 1,
    updatedAt: 2,
    title: "Night Drive",
    artistName: "Lumen",
    handleSlug: "lumen",
    mode: "mixed",
    selectedAuraIds: ["song-1"],
    streamingLinks: [],
    socialLinks: [],
    customLinks: [],
    theme: "midnight",
    visibility: "public",
    ...over,
  };
}

describe("shared public artist page resolver", () => {
  it("5A: artist has only an unlisted page → no embed on /u/$username", () => {
    const unlisted = page({
      id: "hidden",
      handleSlug: "hidden",
      visibility: "unlisted",
      updatedAt: 50,
    });
    expect(pickPrimaryPublicAuraLink([unlisted], "artist-1")).toBeNull();
    expect(selectConfirmedPublicArtistPage([unlisted], "artist-1")).toBeNull();
  });

  it("5A: artist has newer unlisted + older public page → selects public page", () => {
    const olderPublic = page({
      id: "public-old",
      handleSlug: "public-old",
      visibility: "public",
      updatedAt: 10,
    });
    const newerUnlisted = page({
      id: "hidden-new",
      handleSlug: "hidden-new",
      visibility: "unlisted",
      updatedAt: 90,
    });
    expect(pickPrimaryPublicAuraLink([newerUnlisted, olderPublic], "artist-1")?.handleSlug).toBe(
      "public-old",
    );
  });

  it("5B: owner still unknown → no page yet (never another artist's slug)", async () => {
    from.mockReset();
    await expect(
      resolvePublicArtistPageSlugForAura({ auraId: "song-1", ownerUserId: null }),
    ).resolves.toBeNull();
    await expect(
      resolvePublicArtistPageSlugForAura({ auraId: "song-1" }),
    ).resolves.toBeNull();
    expect(from).not.toHaveBeenCalled();
    expect(
      selectConfirmedPublicArtistPage(
        [
          {
            id: "other",
            user_id: "someone-else",
            slug: "other-artist",
            visibility: "public",
            selected_aura_ids: ["song-1"],
          },
        ],
        null,
        { auraId: "song-1" },
      ),
    ).toBeNull();
  });

  it("5B: song appears on both unlisted (first in result) + public page → selects public page", () => {
    const unlistedFirst = {
      id: "unlisted",
      user_id: "artist-1",
      slug: "hidden-first",
      visibility: "unlisted",
      updated_at: "2026-12-27T00:00:00.000Z",
      created_at: "2026-12-01T00:00:00.000Z",
      selected_aura_ids: ["song-1"],
    };
    const publicPage = {
      id: "public",
      user_id: "artist-1",
      slug: "public-page",
      visibility: "public",
      updated_at: "2026-12-20T00:00:00.000Z",
      created_at: "2026-12-01T00:00:00.000Z",
      selected_aura_ids: ["song-1"],
    };
    expect(
      selectConfirmedPublicArtistPage([unlistedFirst, publicPage], "artist-1", { auraId: "song-1" })
        ?.slug,
    ).toBe("public-page");
  });

  it("re-verifies owner and public visibility even if a row slipped through", () => {
    const leaked = {
      id: "leak",
      user_id: "other-artist",
      slug: "other",
      visibility: "public",
      updated_at: 99,
    };
    const ownedUnlisted = {
      id: "mine-hidden",
      user_id: "artist-1",
      slug: "hidden",
      visibility: "unlisted",
      updated_at: 100,
    };
    expect(selectConfirmedPublicArtistPage([leaked, ownedUnlisted], "artist-1")).toBeNull();
  });
});

describe("resolver query waits for the owner", () => {
  beforeEach(() => {
    from.mockReset();
  });

  it("does not query AuraLinks until the song owner is known", async () => {
    await resolvePublicArtistPageSlugForAura({ auraId: "song-1", ownerUserId: undefined });
    expect(from).not.toHaveBeenCalled();
  });
});
