/** @vitest-environment jsdom */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { canMintPlaybackUrl } from "@/lib/auraPlayback.functions";

const playbackCalls: Array<{ auraId: string; headers?: Record<string, string> }> = [];
let playbackImpl: (auraId: string) => Promise<{ url: string; expiresIn: number } | { error: string }> =
  async () => ({ url: "https://example.test/play", expiresIn: 600 });

vi.mock("@/lib/auraPlayback.functions", async () => {
  const actual = await vi.importActual<typeof import("@/lib/auraPlayback.functions")>(
    "@/lib/auraPlayback.functions",
  );
  return {
    ...actual,
    getAuraPlaybackUrl: async (opts: { data: { auraId: string }; headers?: Record<string, string> }) => {
      playbackCalls.push({ auraId: opts.data.auraId, headers: opts.headers });
      return playbackImpl(opts.data.auraId);
    },
  };
});

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: {
      getSession: async () => ({
        data: { session: { access_token: "session-token", user: { id: "auth-owner" } } },
      }),
    },
    storage: { from: () => ({ createSignedUrl: async () => ({ data: null, error: null }) }) },
  },
}));

const {
  clearPlaybackCache,
  getAuraPlayback,
  retryExpiredAuraPlayback,
  setPlaybackCacheScope,
} = await import("@/lib/audioStorage");

describe("playback cache, expiry retry, and draft access", () => {
  beforeEach(() => {
    playbackCalls.length = 0;
    playbackImpl = async () => ({ url: "https://example.test/play", expiresIn: 600 });
    clearPlaybackCache();
    setPlaybackCacheScope("auth-owner");
  });

  it("reuses a scoped cache hit and clears it on sign-out, account switch, and audience change", async () => {
    const first = await getAuraPlayback("aura-1");
    const second = await getAuraPlayback("aura-1");
    expect(first).toEqual({ url: "https://example.test/play" });
    expect(second).toEqual(first);
    expect(playbackCalls).toHaveLength(1);
    expect(playbackCalls[0]?.headers?.Authorization).toBe("Bearer session-token");

    clearPlaybackCache("aura-1");
    await getAuraPlayback("aura-1");
    expect(playbackCalls).toHaveLength(2);

    setPlaybackCacheScope(null);
    await getAuraPlayback("aura-1");
    expect(playbackCalls).toHaveLength(3);

    setPlaybackCacheScope("auth-other");
    await getAuraPlayback("aura-1");
    expect(playbackCalls).toHaveLength(4);
  });

  it("retries expired playback once with fresh authorization", async () => {
    await getAuraPlayback("aura-exp");
    expect(playbackCalls).toHaveLength(1);

    playbackImpl = async () => ({ url: "https://example.test/fresh", expiresIn: 600 });
    const refreshed = await retryExpiredAuraPlayback("aura-exp");
    expect(refreshed).toEqual({ url: "https://example.test/fresh" });
    expect(playbackCalls).toHaveLength(2);

    const again = await retryExpiredAuraPlayback("aura-exp");
    expect(again).toEqual({ url: "https://example.test/fresh" });
    expect(playbackCalls).toHaveLength(3);
  });

  it("allows owner private drafts and denies signed-out or different-account requests", () => {
    expect(
      canMintPlaybackUrl({
        status: "draft",
        auraOwnerProfileId: "owner-1",
        requesterProfileId: "owner-1",
      }),
    ).toBe(true);
    expect(
      canMintPlaybackUrl({
        status: "draft",
        auraOwnerProfileId: "owner-1",
        requesterProfileId: null,
      }),
    ).toBe(false);
    expect(
      canMintPlaybackUrl({
        status: "draft",
        auraOwnerProfileId: "owner-1",
        requesterProfileId: "other-2",
      }),
    ).toBe(false);
    expect(
      canMintPlaybackUrl({
        status: "unlisted",
        auraOwnerProfileId: "owner-1",
        requesterProfileId: null,
      }),
    ).toBe(true);
  });
});
