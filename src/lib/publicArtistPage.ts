// One public artist-page resolver for /u/$username and Song Share.
// Only a confirmed public AuraLink owned by the known artist is eligible.
// Unlisted pages stay reachable at /l/$slug and are never auto-selected.

export type PublicArtistPageCandidate = {
  id?: string | null;
  userId?: string | null;
  user_id?: string | null;
  handleSlug?: string | null;
  slug?: string | null;
  visibility?: string | null;
  updatedAt?: number | string | null;
  updated_at?: number | string | null;
  createdAt?: number | string | null;
  created_at?: number | string | null;
  selectedAuraIds?: unknown;
  selected_aura_ids?: unknown;
};

function ownerIdOf(page: PublicArtistPageCandidate): string | null {
  const owner = page.userId ?? page.user_id;
  return typeof owner === "string" && owner ? owner : null;
}

function slugOf(page: PublicArtistPageCandidate): string | null {
  const slug = page.handleSlug ?? page.slug;
  return typeof slug === "string" && slug ? slug : null;
}

function timeValue(value: number | string | null | undefined): number {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value) {
    const parsed = Date.parse(value);
    if (Number.isFinite(parsed)) return parsed;
    const asNumber = Number(value);
    if (Number.isFinite(asNumber)) return asNumber;
  }
  return 0;
}

function selectedIdsOf(page: PublicArtistPageCandidate): string[] {
  const raw = page.selectedAuraIds ?? page.selected_aura_ids;
  return Array.isArray(raw) ? raw.filter((id): id is string => typeof id === "string") : [];
}

export function isConfirmedPublicArtistPage(
  page: PublicArtistPageCandidate | null | undefined,
  ownerUserId: string | null | undefined,
): boolean {
  if (!page || !ownerUserId) return false;
  return ownerIdOf(page) === ownerUserId && page.visibility === "public" && Boolean(slugOf(page));
}

/** Newest confirmed public page, then created time, then id. */
export function comparePublicArtistPages(
  a: PublicArtistPageCandidate,
  b: PublicArtistPageCandidate,
): number {
  const updated = timeValue(b.updatedAt ?? b.updated_at) - timeValue(a.updatedAt ?? a.updated_at);
  if (updated) return updated;
  const created = timeValue(b.createdAt ?? b.created_at) - timeValue(a.createdAt ?? a.created_at);
  if (created) return created;
  return String(b.id ?? "").localeCompare(String(a.id ?? ""));
}

export function selectConfirmedPublicArtistPage<T extends PublicArtistPageCandidate>(
  pages: T[] | null | undefined,
  ownerUserId: string | null | undefined,
  opts?: { auraId?: string | null },
): T | null {
  if (!ownerUserId || !pages?.length) return null;
  const confirmed = pages.filter((page) => isConfirmedPublicArtistPage(page, ownerUserId));
  if (!confirmed.length) return null;
  const auraId = opts?.auraId;
  const pool =
    auraId && confirmed.some((page) => selectedIdsOf(page).includes(auraId))
      ? confirmed.filter((page) => selectedIdsOf(page).includes(auraId))
      : confirmed;
  return [...pool].sort(comparePublicArtistPages)[0] ?? null;
}

export function publicArtistPageSlug(
  page: PublicArtistPageCandidate | null | undefined,
  ownerUserId: string | null | undefined,
): string | null {
  if (!isConfirmedPublicArtistPage(page, ownerUserId)) return null;
  return slugOf(page!);
}

type AuraLinkQueryRow = PublicArtistPageCandidate & {
  id: string;
  user_id: string;
  slug: string;
  visibility: string;
};

async function loadOwnerPublicArtistPages(ownerUserId: string): Promise<AuraLinkQueryRow[]> {
  const { supabase } = await import("@/integrations/supabase/client");
  const { data, error } = await supabase
    .from("auralinks")
    .select("id, user_id, slug, visibility, updated_at, created_at, selected_aura_ids")
    .eq("user_id", ownerUserId)
    .eq("visibility", "public")
    .order("updated_at", { ascending: false })
    .order("created_at", { ascending: false })
    .order("id", { ascending: false });
  if (error || !data) return [];
  return (data as AuraLinkQueryRow[]).filter((row) => isConfirmedPublicArtistPage(row, ownerUserId));
}

/** Wait for a known owner. Never returns another artist's slug. */
export async function resolvePublicArtistPageForOwner(
  ownerUserId: string | null | undefined,
): Promise<AuraLinkQueryRow | null> {
  if (!ownerUserId) return null;
  try {
    const rows = await loadOwnerPublicArtistPages(ownerUserId);
    return selectConfirmedPublicArtistPage(rows, ownerUserId);
  } catch {
    return null;
  }
}

export async function resolvePublicArtistPageSlugForAura(opts: {
  auraId: string;
  ownerUserId?: string | null;
}): Promise<string | null> {
  if (!opts.ownerUserId) return null;
  try {
    const rows = await loadOwnerPublicArtistPages(opts.ownerUserId);
    const picked = selectConfirmedPublicArtistPage(rows, opts.ownerUserId, { auraId: opts.auraId });
    return publicArtistPageSlug(picked, opts.ownerUserId);
  } catch {
    return null;
  }
}
