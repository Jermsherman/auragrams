// Fan-facing song URLs are only safe once an Aura is unlisted or public.
// Drafts stay private: owners can export artwork, but never copy or print a
// song link that fans cannot open.

import type { AuraStatus } from "./auraStatus";

export function isFanShareableStatus(status: AuraStatus | null | undefined): boolean {
  return status === "public" || status === "unlisted";
}

/**
 * Whether the current viewer may see or copy the song URL.
 * Owners stay private until status is known to be unlisted or public.
 * Visitors only reach this UI for Auras the loader already treated as shareable.
 */
export function canExposeFanSongUrl(opts: {
  status?: AuraStatus | null;
  isOwner?: boolean;
}): boolean {
  if (isFanShareableStatus(opts.status)) return true;
  if (opts.status === "draft") return false;
  return !opts.isOwner;
}

export function fanSongShareUrl(
  url: string,
  opts: { status?: AuraStatus | null; isOwner?: boolean },
): string | null {
  return canExposeFanSongUrl(opts) ? url : null;
}
