// Public AuraLink pages only load public and unlisted Auras
// (`get_shareable_auras`). Builder selection, preview, and publish must use
// the same rule so fans never see a different song set than the owner previewed.

import type { AuraLinkMode } from "./auralink";
import type { AuraStatus } from "./auraStatus";

export type AuraLinkSongRef = {
  id: string;
  status?: AuraStatus | null;
};

export function isAuraLinkPublicEligible(status: AuraStatus | null | undefined): boolean {
  return status === "public" || status === "unlisted";
}

export function eligibleAuraLinkIds(selectedIds: string[], songs: AuraLinkSongRef[]): string[] {
  const byId = new Map(songs.map((song) => [song.id, song]));
  return selectedIds.filter((id) => {
    const song = byId.get(id);
    return !!song && isAuraLinkPublicEligible(song.status);
  });
}

export function selectedDraftSongs(selectedIds: string[], songs: AuraLinkSongRef[]): AuraLinkSongRef[] {
  const selected = new Set(selectedIds);
  return songs.filter((song) => selected.has(song.id) && song.status === "draft");
}

export function selectedUnlistedSongs(
  selectedIds: string[],
  songs: AuraLinkSongRef[],
): AuraLinkSongRef[] {
  const selected = new Set(selectedIds);
  return songs.filter((song) => selected.has(song.id) && song.status === "unlisted");
}

export function selectedMissingSongs(selectedIds: string[], songs: AuraLinkSongRef[]): string[] {
  const known = new Set(songs.map((song) => song.id));
  return selectedIds.filter((id) => !known.has(id));
}

export function featuredEligibleAuraId(
  featuredAuraId: string | undefined,
  eligibleIds: string[],
): string | undefined {
  if (featuredAuraId && eligibleIds.includes(featuredAuraId)) return featuredAuraId;
  return eligibleIds[0];
}

export function unlistedConsentKey(songId: string, destination: string): string {
  return `${songId}::${destination}`;
}

export function hasUnlistedConsent(
  songId: string,
  destination: string,
  consents: Iterable<string>,
): boolean {
  const set = consents instanceof Set ? consents : new Set(consents);
  return set.has(unlistedConsentKey(songId, destination));
}

export function missingUnlistedConsents(
  unlistedIds: string[],
  destination: string,
  consents: Iterable<string>,
): string[] {
  return unlistedIds.filter((id) => !hasUnlistedConsent(id, destination, consents));
}

export function songsThatBecameUnlisted(
  selectedIds: string[],
  previous: AuraLinkSongRef[],
  latest: AuraLinkSongRef[],
): string[] {
  const before = new Map(previous.map((song) => [song.id, song.status]));
  const after = new Map(latest.map((song) => [song.id, song.status]));
  // Any song that is now unlisted and was not already unlisted needs fresh
  // approval — including Public → Draft → Unlisted, where the previous
  // snapshot is draft rather than public.
  return selectedIds.filter((id) => after.get(id) === "unlisted" && before.get(id) !== "unlisted");
}

export type AuraLinkContentInput = {
  mode: AuraLinkMode;
  selectedAuraIds: string[];
  streamingLinks?: unknown[];
  socialLinks?: unknown[];
  customLinks?: unknown[];
};

export function auraLinkLinkCount(page: AuraLinkContentInput): number {
  return (
    (page.streamingLinks?.length ?? 0) +
    (page.socialLinks?.length ?? 0) +
    (page.customLinks?.length ?? 0)
  );
}

export function assertAuraLinkPublishableContent(page: AuraLinkContentInput): void {
  const songs = page.selectedAuraIds.length;
  const links = auraLinkLinkCount(page);
  if (page.mode === "auras" && songs === 0) {
    throw new Error("A public AuraLink needs at least one unlisted or public song.");
  }
  if (page.mode === "streaming_links" && links === 0) {
    throw new Error("A links-only AuraLink needs at least one link.");
  }
  if (page.mode === "mixed" && songs === 0 && links === 0) {
    throw new Error("A mixed AuraLink needs at least one eligible song or link.");
  }
}

/** Songs that remain visible on an already-published AuraLink after a status hop. */
export function auraLinkSongsAfterStatusChange(
  selectedIds: string[],
  songs: AuraLinkSongRef[],
): string[] {
  return eligibleAuraLinkIds(selectedIds, songs);
}

/**
 * After Public → Draft, drop the song from the published AuraLink selection so
 * a later Unlisted hop cannot reappear without a fresh add + consent.
 */
export function auraLinkIdsAfterDraft(selectedIds: string[], auraId: string): string[] {
  return selectedIds.filter((id) => id !== auraId);
}

export function publicAuraLinkSongSet(
  selectedIds: string[],
  songs: AuraLinkSongRef[],
  featuredAuraId?: string,
): { ids: string[]; featuredId: string | undefined } {
  const ids = eligibleAuraLinkIds(selectedIds, songs);
  return { ids, featuredId: featuredEligibleAuraId(featuredAuraId, ids) };
}

export type AuraLinkPublishInput = {
  mode: AuraLinkMode;
  title: string;
  selectedIds: string[];
  songs: AuraLinkSongRef[];
  totalLinks: number;
  uploadingCover?: boolean;
  unlistedAcknowledged?: boolean;
  destination?: string;
  unlistedConsents?: Iterable<string>;
};

export type AuraLinkPublishState = {
  eligibleIds: string[];
  draftIds: string[];
  unlistedIds: string[];
  missingIds: string[];
  canPublish: boolean;
  blockedReason: string | null;
};

export function auraLinkPublishState(input: AuraLinkPublishInput): AuraLinkPublishState {
  const eligibleIds = eligibleAuraLinkIds(input.selectedIds, input.songs);
  const draftIds = selectedDraftSongs(input.selectedIds, input.songs).map((s) => s.id);
  const unlistedIds = selectedUnlistedSongs(input.selectedIds, input.songs).map((s) => s.id);
  const missingIds = selectedMissingSongs(input.selectedIds, input.songs);
  const hasEligibleMusic = eligibleIds.length > 0;
  const hasLinks = input.totalLinks > 0;
  const titleOk = input.title.trim().length > 1;
  const destination = input.destination ?? "new";
  const missingConsents =
    input.unlistedConsents !== undefined
      ? missingUnlistedConsents(unlistedIds, destination, input.unlistedConsents)
      : unlistedIds.length > 0 && input.unlistedAcknowledged !== true
        ? unlistedIds
        : [];
  const needsUnlistedAck = missingConsents.length > 0;

  let contentOk = false;
  if (input.mode === "auras") contentOk = hasEligibleMusic;
  else if (input.mode === "streaming_links") contentOk = hasLinks;
  else contentOk = hasEligibleMusic || hasLinks;

  let blockedReason: string | null = null;
  if (input.uploadingCover) {
    blockedReason = "Cover image is still uploading.";
  } else if (!titleOk) {
    blockedReason = "Add a title before publishing.";
  } else if (input.mode === "auras" && !hasEligibleMusic) {
    blockedReason =
      draftIds.length > 0
        ? "Publish is blocked until at least one unlisted or public song is selected. Draft songs stay private and fans cannot play them."
        : "Select at least one unlisted or public song. Drafts cannot appear on a public AuraLink.";
  } else if (input.mode === "mixed" && !hasEligibleMusic && !hasLinks) {
    blockedReason =
      draftIds.length > 0
        ? "Publish is blocked until at least one unlisted or public song is selected, or you add a streaming link. Draft songs stay private and fans cannot play them."
        : "Add a streaming link or at least one unlisted or public song.";
  } else if (input.mode === "streaming_links" && !hasLinks) {
    blockedReason = "Add at least one link before publishing.";
  } else if (needsUnlistedAck) {
    blockedReason =
      "Unlisted songs become playable to anyone who opens this public AuraLink. Confirm the wider exposure before publishing.";
  }

  const canPublish = !input.uploadingCover && titleOk && contentOk && !needsUnlistedAck;

  return {
    eligibleIds,
    draftIds,
    unlistedIds,
    missingIds,
    canPublish,
    blockedReason: canPublish ? null : blockedReason,
  };
}

export const UNLISTED_AURALINK_WARNING =
  "This song is unlisted. Adding it to a public AuraLink lets anyone who opens the page play it, even if they never had the song's private link.";
