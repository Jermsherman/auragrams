// Cloud-backed AuraLink CRUD. Source of truth for AuraLinks lives in
// Supabase (public.auralinks). RLS: public read, owner CRUD.

import { supabase } from "@/integrations/supabase/client";
import type {
  AuraLinkPage,
  AuraLinkMode,
  AuraLinkStreamingLink,
  AuraLinkSocialLink,
  AuraLinkCustomLink,
  AuraLinkTheme,
  AuraLinkThemePreset,
} from "./auralink";
import { slugify } from "./auralink";
import {
  assertAuraLinkPublishableContent,
  auraLinkIdsAfterDraft,
  isAuraLinkPublicEligible,
} from "./auraLinkEligibility";
import type { AuraStatus } from "./auraStatus";
import { pickPrimaryPublicAuraLink } from "./auraLinkCatalog";
import { mapAuraRowToSaved, getShareableAuras, hydratePublicAuraAudioUrls } from "./cloudAura";
import type { SavedAura } from "./farm";

type Row = {
  id: string;
  user_id: string;
  hide_badge?: boolean | null;
  artist_profile_id: string | null;
  created_at: string;
  updated_at: string;
  title: string;
  artist_name: string;
  slug: string;
  description: string | null;
  profile_image_url: string | null;
  mode: string;
  selected_aura_ids: unknown;
  featured_aura_id: string | null;
  streaming_links: unknown;
  social_links: unknown;
  custom_links: unknown;
  theme: unknown;
  seo_title: string | null;
  seo_description: string | null;
  social_preview_image: string | null;
  visibility: string;
};

function asArray<T>(v: unknown): T[] {
  return Array.isArray(v) ? (v as T[]) : [];
}

export function rowToPage(row: Row): AuraLinkPage {
  return {
    id: row.id,
    userId: row.user_id,
    createdAt: new Date(row.created_at).getTime(),
    updatedAt: new Date(row.updated_at).getTime(),
    title: row.title,
    artistName: row.artist_name,
    handleSlug: row.slug,
    description: row.description ?? undefined,
    profileImageUrl: row.profile_image_url ?? undefined,
    mode: (row.mode as AuraLinkMode) ?? "mixed",
    selectedAuraIds: asArray<string>(row.selected_aura_ids),
    featuredAuraId: row.featured_aura_id ?? undefined,
    streamingLinks: asArray<AuraLinkStreamingLink>(row.streaming_links),
    socialLinks: asArray<AuraLinkSocialLink>(row.social_links),
    customLinks: asArray<AuraLinkCustomLink>(row.custom_links),
    theme: (row.theme as AuraLinkTheme | AuraLinkThemePreset) ?? "midnight",
    visibility: (row.visibility as "public" | "unlisted") ?? "public",
    seoTitle: row.seo_title ?? undefined,
    seoDescription: row.seo_description ?? undefined,
    socialPreviewImage: row.social_preview_image ?? undefined,
    hideBadge: row.hide_badge === true,
  };
}

function pageToRow(page: AuraLinkPage, userId: string) {
  return {
    id: page.id,
    user_id: userId,
    title: page.title,
    artist_name: page.artistName ?? "",
    slug: page.handleSlug,
    description: page.description ?? null,
    profile_image_url: page.profileImageUrl ?? null,
    mode: page.mode,
    selected_aura_ids: page.selectedAuraIds ?? [],
    featured_aura_id: page.featuredAuraId ?? null,
    streaming_links: page.streamingLinks ?? [],
    social_links: page.socialLinks ?? [],
    custom_links: page.customLinks ?? [],
    theme: page.theme ?? "midnight",
    seo_title: page.seoTitle ?? null,
    seo_description: page.seoDescription ?? null,
    social_preview_image: page.socialPreviewImage ?? null,
    visibility: page.visibility ?? "public",
    hide_badge: page.hideBadge === true,
  };
}

export async function listMyAuraLinks(profileId: string): Promise<AuraLinkPage[]> {
  const { data, error } = await supabase
    .from("auralinks")
    .select("*")
    .eq("user_id", profileId)
    .order("updated_at", { ascending: false });
  if (error) throw error;
  return (data as Row[] | null)?.map(rowToPage) ?? [];
}

export async function getAuraLinkById(id: string): Promise<AuraLinkPage | null> {
  const { data, error } = await supabase
    .from("auralinks")
    .select("*")
    .eq("id", id)
    .maybeSingle();
  if (error) return null;
  return data ? rowToPage(data as Row) : null;
}

export async function getAuraLinkBySlug(slug: string): Promise<AuraLinkPage | null> {
  const { data, error } = await supabase
    .from("auralinks")
    .select("*")
    .eq("slug", slug)
    .maybeSingle();
  if (error) return null;
  return data ? rowToPage(data as Row) : null;
}

/** Newest confirmed public AuraLink for an artist. Unlisted pages stay on /l/$slug only. */
export async function getPrimaryPublicAuraLinkForUser(
  profileId: string,
): Promise<AuraLinkPage | null> {
  if (!profileId) return null;
  const { data, error } = await supabase
    .from("auralinks")
    .select("*")
    .eq("user_id", profileId)
    .eq("visibility", "public")
    .order("updated_at", { ascending: false })
    .order("created_at", { ascending: false })
    .order("id", { ascending: false });
  if (error || !data) return null;
  const pages = (data as Row[])
    .map(rowToPage)
    .filter((page) => page.userId === profileId && page.visibility === "public");
  return pickPrimaryPublicAuraLink(pages, profileId);
}

/** Public/unlisted Auras for a published AuraLink. Private storage paths stay off the payload. */
export async function loadPublicAuraLinkAuras(page: AuraLinkPage): Promise<SavedAura[]> {
  if (!page.selectedAuraIds.length) return [];
  const rows = await getShareableAuras(page.selectedAuraIds);
  const auras = rows
    .filter((row) => row.status === "public" || row.status === "unlisted")
    .map((row) => {
      const saved = mapAuraRowToSaved(row);
      return { ...saved, audioStoragePath: undefined };
    });
  await hydratePublicAuraAudioUrls(auras);
  return auras;
}

const RESERVED_SLUGS = new Set([
  "admin","api","auth","login","app","www","root","help","about","faq",
  "create","auralink","auracle","aura","farm","artist","l","settings",
  "onboarding","public","generating","404","signin","signup",
]);

export async function ensureUniqueSlug(base: string, ignoreId?: string): Promise<string> {
  const start = slugify(base);
  let s = RESERVED_SLUGS.has(start) ? `${start}-1` : start;
  let i = 2;
  // Cap attempts to avoid infinite loops in degenerate cases.
  for (let attempts = 0; attempts < 30; attempts++) {
    if (!RESERVED_SLUGS.has(s)) {
      const { data } = await supabase
        .from("auralinks")
        .select("id")
        .eq("slug", s)
        .maybeSingle();
      if (!data || data.id === ignoreId) return s;
    }
    s = `${start}-${i++}`;
  }
  return `${start}-${Date.now().toString(36)}`;
}

/** Keep only songs fans can actually load on a public AuraLink. */
export async function sanitizeAuraLinkSongIds(
  profileId: string,
  selectedIds: string[],
): Promise<string[]> {
  const unique = Array.from(new Set(selectedIds.filter(Boolean)));
  if (!unique.length) return [];
  const { data, error } = await supabase
    .from("auras")
    .select("id,status,user_id")
    .eq("user_id", profileId)
    .in("id", unique);
  if (error) throw error;
  const eligible = new Set(
    ((data ?? []) as Array<{ id: string; status: AuraStatus | null }>)
      .filter((row) => isAuraLinkPublicEligible(row.status))
      .map((row) => row.id),
  );
  return selectedIds.filter((id) => eligible.has(id));
}

export async function withEligibleSongs(
  profileId: string,
  page: AuraLinkPage,
): Promise<AuraLinkPage> {
  const selectedAuraIds = await sanitizeAuraLinkSongIds(profileId, page.selectedAuraIds ?? []);
  const featuredAuraId =
    page.featuredAuraId && selectedAuraIds.includes(page.featuredAuraId)
      ? page.featuredAuraId
      : selectedAuraIds[0];
  const next = { ...page, selectedAuraIds, featuredAuraId };
  assertAuraLinkPublishableContent(next);
  return next;
}

function confirmSavedAuraLink(data: Row | null, action: string): AuraLinkPage {
  if (!data) {
    throw new Error(`AuraLink ${action} did not save.`);
  }
  return rowToPage(data);
}

export async function saveAuraLink(profileId: string, page: AuraLinkPage): Promise<AuraLinkPage> {
  const eligible = await withEligibleSongs(profileId, page);
  const row = pageToRow(eligible, profileId);
  const { data, error } = await supabase
    .from("auralinks")
    .insert(row)
    .select("*")
    .single();
  if (error) throw error;
  return confirmSavedAuraLink(data as Row | null, "create");
}

export async function updateAuraLink(
  id: string,
  profileId: string,
  patch: Partial<AuraLinkPage>,
): Promise<AuraLinkPage> {
  // Build a row patch only with present fields.
  const rp: Record<string, unknown> = {};
  if (patch.title !== undefined) rp.title = patch.title;
  if (patch.artistName !== undefined) rp.artist_name = patch.artistName;
  if (patch.handleSlug !== undefined) rp.slug = patch.handleSlug;
  if (patch.description !== undefined) rp.description = patch.description ?? null;
  if (patch.profileImageUrl !== undefined) rp.profile_image_url = patch.profileImageUrl ?? null;
  if (patch.mode !== undefined) rp.mode = patch.mode;
  const existing = await getAuraLinkById(id);
  if (!existing || existing.userId !== profileId) {
    throw new Error("AuraLink update did not save.");
  }
  const nextMode = patch.mode ?? existing.mode;
  const nextStreaming = patch.streamingLinks ?? existing.streamingLinks;
  const nextSocial = patch.socialLinks ?? existing.socialLinks;
  const nextCustom = patch.customLinks ?? existing.customLinks;
  let nextSelected = existing.selectedAuraIds;
  if (patch.selectedAuraIds !== undefined) {
    nextSelected = await sanitizeAuraLinkSongIds(profileId, patch.selectedAuraIds);
    rp.selected_aura_ids = nextSelected;
  }
  const requestedFeatured =
    patch.featuredAuraId !== undefined ? patch.featuredAuraId : existing.featuredAuraId;
  const nextFeatured =
    requestedFeatured && nextSelected.includes(requestedFeatured)
      ? requestedFeatured
      : nextSelected[0];
  if (patch.selectedAuraIds !== undefined || patch.featuredAuraId !== undefined) {
    rp.featured_aura_id = nextFeatured ?? null;
  }
  assertAuraLinkPublishableContent({
    mode: nextMode,
    selectedAuraIds: nextSelected,
    streamingLinks: nextStreaming,
    socialLinks: nextSocial,
    customLinks: nextCustom,
  });
  if (patch.streamingLinks !== undefined) rp.streaming_links = patch.streamingLinks;
  if (patch.socialLinks !== undefined) rp.social_links = patch.socialLinks;
  if (patch.customLinks !== undefined) rp.custom_links = patch.customLinks;
  if (patch.theme !== undefined) rp.theme = patch.theme;
  if (patch.seoTitle !== undefined) rp.seo_title = patch.seoTitle ?? null;
  if (patch.seoDescription !== undefined) rp.seo_description = patch.seoDescription ?? null;
  if (patch.socialPreviewImage !== undefined) rp.social_preview_image = patch.socialPreviewImage ?? null;
  if (patch.visibility !== undefined) rp.visibility = patch.visibility;
  if (patch.hideBadge !== undefined) rp.hide_badge = patch.hideBadge;

  const { data, error } = await supabase
    .from("auralinks")
    .update(rp as never)
    .eq("id", id)
    .eq("user_id", profileId)
    .select("*")
    .maybeSingle();
  if (error) throw error;
  return confirmSavedAuraLink(data as Row | null, "update");
}

/**
 * Remove a song from the owner's AuraLinks when it returns to draft so a later
 * unlisted hop cannot reappear on an already-published artist page.
 */
export async function detachAuraFromOwnerAuraLinks(profileId: string, auraId: string): Promise<void> {
  const pages = await listMyAuraLinks(profileId);
  for (const page of pages) {
    if (!page.selectedAuraIds.includes(auraId)) continue;
    const selectedAuraIds = auraLinkIdsAfterDraft(page.selectedAuraIds, auraId);
    const featuredAuraId =
      page.featuredAuraId && selectedAuraIds.includes(page.featuredAuraId)
        ? page.featuredAuraId
        : selectedAuraIds[0] ?? null;
    const { error } = await supabase
      .from("auralinks")
      .update({
        selected_aura_ids: selectedAuraIds,
        featured_aura_id: featuredAuraId,
      } as never)
      .eq("id", page.id)
      .eq("user_id", profileId);
    if (error) throw error;
  }
}

export async function deleteAuraLink(id: string, profileId: string): Promise<void> {
  const { error } = await supabase
    .from("auralinks")
    .delete()
    .eq("id", id)
    .eq("user_id", profileId);
  if (error) throw error;
}
