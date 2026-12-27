// Song-page share URLs. Timestamp links start the full track at a moment.
// They are never clipped or restricted excerpts.

import { canExposeFanSongUrl, fanSongShareUrl } from "./auraShare";
import type { AuraStatus } from "./auraStatus";
import { formatSongClock, songTimestampShareSeconds } from "./songTimestamp";

export function songPagePath(auraId: string): string {
  return `/aura/${auraId}`;
}

export function artistPagePath(slug: string): string {
  return `/l/${slug}`;
}

export function absoluteAppUrl(path: string, origin?: string): string {
  const base =
    origin ??
    (typeof window !== "undefined" ? window.location.origin : "https://auragrams.lovable.app");
  return `${base.replace(/\/$/, "")}${path.startsWith("/") ? path : `/${path}`}`;
}

export function cleanSongShareUrl(opts: {
  auraId: string;
  status?: AuraStatus | null;
  origin?: string;
}): string | null {
  const url = absoluteAppUrl(songPagePath(opts.auraId), opts.origin);
  return fanSongShareUrl(url, { status: opts.status });
}

export function timestampSongShareUrl(opts: {
  auraId: string;
  seconds: number;
  status?: AuraStatus | null;
  origin?: string;
}): string | null {
  if (!canExposeFanSongUrl({ status: opts.status })) return null;
  const t = songTimestampShareSeconds(opts.seconds);
  return `${absoluteAppUrl(songPagePath(opts.auraId), opts.origin)}?t=${t}`;
}

export function timestampLinkExplanation(seconds: number): string {
  const clock = formatSongClock(songTimestampShareSeconds(seconds));
  return `Timestamp link: starts the full track at ${clock}. This is not a clipped or restricted excerpt.`;
}

export function excerptDistinctionCopy(): string {
  return "A timestamp link plays the whole song from that moment. It does not clip or restrict the recording.";
}

export async function findArtistPageSlugForAura(opts: {
  auraId: string;
  ownerUserId?: string | null;
}): Promise<string | null> {
  const { resolvePublicArtistPageSlugForAura } = await import("./publicArtistPage");
  return resolvePublicArtistPageSlugForAura(opts);
}
