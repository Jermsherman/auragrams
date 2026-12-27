// Public AuraLink catalog layout helpers. Keep featured-hero, queue, avatar,
// and music-first ordering in one place so the live page, fan preview, and
// tests share the same rules.

import {
  DEFAULT_SECTION_ORDER,
  LINKS_FIRST_SECTION_ORDER,
  type AuraLinkPage,
  type AuraLinkSectionKey,
  type AuraLinkTheme,
  type AuraLinkThemePreset,
} from "./auralink";
import type { SavedAura } from "./farm";

export function resolveSectionOrder(
  theme: AuraLinkPage["theme"] | undefined,
): AuraLinkSectionKey[] {
  if (theme && typeof theme !== "string" && theme.sectionOrder?.length) {
    return theme.sectionOrder;
  }
  return DEFAULT_SECTION_ORDER;
}

export function isMusicFirstSectionOrder(order: AuraLinkSectionKey[] | undefined): boolean {
  const resolved = order?.length ? order : DEFAULT_SECTION_ORDER;
  const auras = resolved.indexOf("auras");
  const streaming = resolved.indexOf("streaming");
  const custom = resolved.indexOf("custom");
  if (auras < 0) return true;
  if (streaming >= 0 && auras > streaming) return false;
  if (custom >= 0 && auras > custom) return false;
  return true;
}

export function sectionOrderForMusicFirst(musicFirst: boolean): AuraLinkSectionKey[] {
  return musicFirst ? [...DEFAULT_SECTION_ORDER] : [...LINKS_FIRST_SECTION_ORDER];
}

export function withSectionOrder(
  theme: AuraLinkTheme | AuraLinkThemePreset,
  order: AuraLinkSectionKey[],
): AuraLinkTheme {
  if (typeof theme === "string") {
    return { name: theme, mode: "preset", preset: theme, sectionOrder: order };
  }
  return { ...theme, sectionOrder: order };
}

export function catalogAuraEntries(page: AuraLinkPage, auras: SavedAura[]): SavedAura[] {
  return page.selectedAuraIds
    .map((id) => auras.find((aura) => aura.id === id))
    .filter((aura): aura is SavedAura => Boolean(aura));
}

export function featuredCatalogAura(
  page: AuraLinkPage,
  auras: SavedAura[],
): SavedAura | undefined {
  const entries = catalogAuraEntries(page, auras);
  const featuredId = page.featuredAuraId ?? page.selectedAuraIds[0];
  return entries.find((aura) => aura.id === featuredId) ?? entries[0];
}

export function artistMonogram(name: string | undefined | null): string {
  const trimmed = (name ?? "").trim();
  if (!trimmed) return "A";
  const parts = trimmed.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0]![0] ?? ""}${parts[1]![0] ?? ""}`.toUpperCase();
  }
  return trimmed.slice(0, 1).toUpperCase();
}

export function hasDistinctProfileImage(url: string | undefined | null): boolean {
  return Boolean(url && url.trim());
}

export function pickPrimaryPublicAuraLink(pages: AuraLinkPage[]): AuraLinkPage | null {
  const published = pages.filter(
    (page) => page.visibility === "public" || page.visibility === "unlisted",
  );
  if (!published.length) return null;
  const publicPages = published.filter((page) => page.visibility === "public");
  const pool = publicPages.length ? publicPages : published;
  return [...pool].sort((a, b) => b.updatedAt - a.updatedAt)[0] ?? null;
}

export function fanPreviewSongSet(
  page: Pick<AuraLinkPage, "selectedAuraIds" | "featuredAuraId">,
  auras: Array<Pick<SavedAura, "id" | "status">>,
): { ids: string[]; featuredId: string | undefined } {
  const eligible = new Set(
    auras
      .filter((aura) => aura.status === "public" || aura.status === "unlisted")
      .map((aura) => aura.id),
  );
  const ids = page.selectedAuraIds.filter((id) => eligible.has(id));
  const featuredId =
    page.featuredAuraId && ids.includes(page.featuredAuraId) ? page.featuredAuraId : ids[0];
  return { ids, featuredId };
}
