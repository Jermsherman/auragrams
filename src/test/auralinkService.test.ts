import { beforeEach, describe, expect, it, vi } from "vitest";

const state = {
  auras: [] as Array<{ id: string; status: string; user_id: string }>,
  pages: new Map<string, Record<string, unknown>>(),
  updateResult: "ok" as "ok" | "null" | "error",
};

vi.mock("@/integrations/supabase/client", () => {
  const from = (table: string) => {
    const filters: Record<string, unknown> = {};
    const api: Record<string, unknown> = {};
    const chain = () => api;
    api.select = chain;
    api.insert = (row: Record<string, unknown>) => {
      state.pages.set(String(row.id), row);
      return api;
    };
    api.update = (patch: Record<string, unknown>) => {
      api._patch = patch;
      return api;
    };
    api.eq = (key: string, value: unknown) => {
      filters[key] = value;
      return api;
    };
    api.in = (_key: string, ids: string[]) => {
      filters.ids = ids;
      return api;
    };
    api.order = chain;
    api.maybeSingle = async () => {
      if (table === "auralinks") {
        const page = state.pages.get(String(filters.id));
        return { data: page ?? null, error: null };
      }
      return { data: null, error: null };
    };
    api.single = async () => {
      if (state.updateResult === "error") return { data: null, error: { message: "denied" } };
      if (state.updateResult === "null") return { data: null, error: null };
      const page = [...state.pages.values()][0] ?? null;
      return { data: page, error: null };
    };
    api.then = undefined;
    // Support awaited queries that are not single/maybeSingle.
    (api as { then?: unknown }).then = (
      resolve: (value: { data: unknown; error: unknown }) => void,
    ) => {
      if (table === "auras") {
        const ids = (filters.ids as string[] | undefined) ?? [];
        resolve({
          data: state.auras.filter((row) => ids.includes(row.id) && row.user_id === filters.user_id),
          error: null,
        });
        return;
      }
      if (table === "auralinks" && api._patch) {
        if (state.updateResult === "error") {
          resolve({ data: null, error: { message: "denied" } });
          return;
        }
        if (state.updateResult === "null") {
          resolve({ data: null, error: null });
          return;
        }
        const id = String(filters.id);
        const current = state.pages.get(id) ?? { id, user_id: filters.user_id };
        const next = { ...current, ...(api._patch as Record<string, unknown>) };
        state.pages.set(id, next);
        resolve({ data: next, error: null });
        return;
      }
      resolve({ data: [], error: null });
    };
    return api;
  };
  return { supabase: { from } };
});

const { saveAuraLink, updateAuraLink } = await import("@/lib/auralinkService");

const basePage = {
  id: "page-1",
  createdAt: Date.now(),
  updatedAt: Date.now(),
  title: "Night Drive",
  artistName: "Phase Two",
  handleSlug: "night-drive",
  mode: "auras" as const,
  selectedAuraIds: ["public-1"],
  featuredAuraId: "public-1",
  streamingLinks: [],
  socialLinks: [],
  customLinks: [],
  theme: "midnight" as const,
  visibility: "public" as const,
};

describe("AuraLink save validation", () => {
  beforeEach(() => {
    state.auras = [
      { id: "public-1", status: "public", user_id: "profile-1" },
      { id: "public-2", status: "public", user_id: "profile-1" },
      { id: "draft-1", status: "draft", user_id: "profile-1" },
    ];
    state.pages = new Map();
    state.updateResult = "ok";
  });

  it("rejects create when the last eligible song is gone", async () => {
    await expect(
      saveAuraLink("profile-1", { ...basePage, selectedAuraIds: ["draft-1"] }),
    ).rejects.toThrow(/unlisted or public song/);
  });

  it("allows a links-only page and rejects an empty mixed page", async () => {
    await expect(
      saveAuraLink("profile-1", {
        ...basePage,
        mode: "mixed",
        selectedAuraIds: ["draft-1"],
        streamingLinks: [],
      }),
    ).rejects.toThrow(/eligible song or link/);

    const saved = await saveAuraLink("profile-1", {
      ...basePage,
      id: "page-links",
      mode: "streaming_links",
      selectedAuraIds: [],
      streamingLinks: [
        { id: "s1", platformName: "spotify", label: "Spotify", url: "https://open.spotify.com", order: 0 },
      ],
    });
    expect(saved.mode).toBe("streaming_links");
  });

  it("updates the featured song only when it remains eligible", async () => {
    state.pages.set("page-1", {
      id: "page-1",
      user_id: "profile-1",
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      title: "Night Drive",
      artist_name: "Phase Two",
      slug: "night-drive",
      description: null,
      profile_image_url: null,
      mode: "auras",
      selected_aura_ids: ["public-1", "public-2"],
      featured_aura_id: "public-1",
      streaming_links: [],
      social_links: [],
      custom_links: [],
      theme: "midnight",
      seo_title: null,
      seo_description: null,
      social_preview_image: null,
      visibility: "public",
    });
    const saved = await updateAuraLink("page-1", "profile-1", {
      selectedAuraIds: ["public-1", "public-2"],
      featuredAuraId: "draft-1",
    });
    expect(saved?.featuredAuraId).toBe("public-1");
  });

  it("throws on a null or failed save so the UI cannot show success", async () => {
    state.updateResult = "null";
    await expect(saveAuraLink("profile-1", basePage)).rejects.toThrow(/did not save/);
    state.updateResult = "error";
    await expect(saveAuraLink("profile-1", { ...basePage, id: "page-2" })).rejects.toBeTruthy();
  });
});
