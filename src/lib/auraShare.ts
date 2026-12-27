// Fan-facing song URLs are only safe once an Aura is confirmed unlisted or public.
// Unknown, missing, or draft status is unshareable: owners can export artwork,
// but never copy or print a song link that fans cannot open.

import type { AuraStatus } from "./auraStatus";

export function isFanShareableStatus(status: AuraStatus | null | undefined): boolean {
  return status === "public" || status === "unlisted";
}

/**
 * Whether the current viewer may see or copy the song URL.
 * Only a confirmed public or unlisted status is shareable.
 */
export function canExposeFanSongUrl(opts: {
  status?: AuraStatus | null;
  isOwner?: boolean;
}): boolean {
  return isFanShareableStatus(opts.status);
}

export function fanSongShareUrl(
  url: string,
  opts: { status?: AuraStatus | null; isOwner?: boolean },
): string | null {
  return canExposeFanSongUrl(opts) ? url : null;
}
