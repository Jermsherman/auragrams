import { normalizeCoreShape, type CoreShape } from "./coreShape";
import { getTrack, saveTrack, type Track } from "./tracks";
import { isAuraSaved, saveAuraFromTrack, getSavedAuras } from "./farm";

export type CoreEditDraft = {
  coreShape: CoreShape;
};

/** Snapshot used so Cancel and failed Save can restore the published Aura. */
export function snapshotPublishedAura(id: string): Track | null {
  return getTrack(id);
}

export function draftCoreShape(track: Pick<Track, "coreShape"> | null | undefined): CoreShape {
  return normalizeCoreShape(track?.coreShape);
}

/**
 * Apply a Core edit only after a successful save.
 * On failure the published track and farm copy stay unchanged and the caller
 * keeps `draft` so the artist can retry.
 */
export async function commitCoreShapeEdit(opts: {
  track: Track;
  draft: CoreEditDraft;
  persistCloud?: (updated: Track) => Promise<void>;
}): Promise<{ ok: true; track: Track } | { ok: false; error: unknown; draft: CoreEditDraft }> {
  const nextShape = normalizeCoreShape(opts.draft.coreShape);
  const updated: Track = { ...opts.track, coreShape: nextShape };
  try {
    if (opts.persistCloud) {
      await opts.persistCloud(updated);
    }
    saveTrack(updated);
    if (isAuraSaved(updated.id)) saveAuraFromTrack(updated);
    return { ok: true, track: updated };
  } catch (error) {
    return { ok: false, error, draft: { coreShape: nextShape } };
  }
}

/** Cancel restores the last saved Core; drafts never write through. */
export function cancelCoreShapeEdit(published: Pick<Track, "coreShape">): CoreShape {
  return normalizeCoreShape(published.coreShape);
}

export function publishedFarmCoreShape(id: string): CoreShape {
  const saved = getSavedAuras().find((a) => a.id === id);
  return normalizeCoreShape(saved?.coreShape);
}
