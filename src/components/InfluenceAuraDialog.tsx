// Influence Aura, but as a modal dialog. Same logic as the previous
// /aura/$id/influence route, but in-place — so users can shape mood,
// color, vibe note, and identity right after generating an Aura.

import { useEffect, useMemo, useState } from "react";
import { Loader2, Sparkles } from "lucide-react";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Aurascope } from "@/components/Aurascope";
import { MoodPicker } from "@/components/MoodPicker";
import { ColorInfluence } from "@/components/ColorInfluence";
import { IdentitySelector } from "@/components/IdentitySelector";
import { CoreShapeSelector } from "@/components/CoreShapeSelector";
import { PlanetStyleControls } from "@/components/PlanetStyleControls";
import { LookChoice } from "@/components/LookChoice";
import { BandCustomizer } from "@/components/BandCustomizer";
import { DEFAULT_PLANET_SETTINGS, type PlanetAuraSettings } from "@/lib/planetAura";
import {
  defaultOrbVisualStyle,
  defaultPlanetVisualStyle,
  planetSettingsFromStyle,
  usesPlanetRenderer,
  vividPlanetAuraColors,
  vividPlanetPalette,
  type VisualStyle,
} from "@/lib/visualStyle";
import { DEFAULT_BANDS, resolveBands, type BandsConfig } from "@/lib/auraBands";
import { generateAura, type UserColorInfluence } from "@/lib/aura";
import { generateAuraInputFromTrack } from "@/lib/auraInputs";
import { persistableMoodTags } from "@/lib/moodGroups";
import { flags } from "@/lib/featureFlags";
import { updateTrack, type Track } from "@/lib/tracks";
import { getSavedAura, isAuraSaved, saveAuraFromTrack, savedAuraFromTrack } from "@/lib/farm";
import { saveAuraToCloud } from "@/lib/cloudAura";
import { useAuth } from "@/hooks/useAuth";
import type { VisibilityMode, ArtistProfile } from "@/lib/identity";
import { cancelCoreShapeEdit, commitCoreShapeEdit } from "@/lib/coreShapeEdit";
import { normalizeCoreShape, type CoreShape } from "@/lib/coreShape";

const DEFAULT_INFLUENCE: UserColorInfluence = {
  mode: "surprise",
  colors: [],
  description: "",
};

type Props = {
  track: Track;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Called when influence has been applied; receives the patched track. */
  onApplied?: (track: Track) => void;
};

export function InfluenceAuraDialog({ track, open, onOpenChange, onApplied }: Props) {
  const { profile } = useAuth();
  const [moods, setMoods] = useState<string[]>(track.moods ?? []);
  const [influence, setInfluence] = useState<UserColorInfluence>(
    track.userColorInfluence ?? DEFAULT_INFLUENCE,
  );
  const [vibeNote, setVibeNote] = useState(track.influenceSettings?.vibeNote ?? "");
  const [coreShape, setCoreShape] = useState<CoreShape>(normalizeCoreShape(track.coreShape));
  const [visualStyle, setVisualStyle] = useState<VisualStyle | undefined>(track.visualStyle);
  const [planetSettings, setPlanetSettings] = useState<PlanetAuraSettings>(
    planetSettingsFromStyle(track.visualStyle),
  );
  const [previewNew, setPreviewNew] = useState(usesPlanetRenderer(track.visualStyle, track.coreShape));
  const [lookId, setLookId] = useState<string | null>(null);
  const [history, setHistory] = useState<
    { coreShape: CoreShape; visualStyle?: VisualStyle; planetSettings: PlanetAuraSettings; previewNew: boolean; lookId: string | null }[]
  >([]);
  const [bands, setBands] = useState<BandsConfig>(resolveBands(track.bands, DEFAULT_BANDS));
  const [hasVocals, setHasVocals] = useState(track.hasVocals !== false);
  const [identity, setIdentity] = useState<{
    mode: VisibilityMode;
    artistProfileId: string | null;
  }>({
    mode: (track.visibilityMode as VisibilityMode) ?? "artist",
    artistProfileId: null,
  });
  const [resolved, setResolved] = useState<{
    artistProfile: ArtistProfile | null;
    publicArtistName: string;
    publicHandle: string;
  } | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  // Reset state whenever a different track or fresh open occurs.
  useEffect(() => {
    if (!open) return;
    setMoods(track.moods ?? []);
    setInfluence(track.userColorInfluence ?? DEFAULT_INFLUENCE);
    setVibeNote(track.influenceSettings?.vibeNote ?? "");
    setCoreShape(normalizeCoreShape(track.coreShape));
    setVisualStyle(track.visualStyle);
    setPlanetSettings(planetSettingsFromStyle(track.visualStyle));
    setPreviewNew(usesPlanetRenderer(track.visualStyle, track.coreShape));
    setLookId(null);
    setHistory([]);
    setBands(resolveBands(track.bands, DEFAULT_BANDS));
    setHasVocals(track.hasVocals !== false);
    setSaveError(null);
    setIdentity({
      mode: (track.visibilityMode as VisibilityMode) ?? "artist",
      artistProfileId: null,
    });
  }, [open, track]);

  const preview = useMemo(
    () =>
      generateAura(
        generateAuraInputFromTrack(track, {
          previewId: track.id + "-preview",
          moods,
          userColorInfluence: influence,
          vibeSeed: vibeNote,
        }),
      ),
    [track, moods, influence, vibeNote],
  );

  const previewVibe = preview.vibeDescription;

  const previewPlanet = coreShape === "sphere" && (previewNew || usesPlanetRenderer(visualStyle, coreShape));
  const previewStyle =
    coreShape !== "sphere"
      ? visualStyle
      : previewPlanet
        ? defaultPlanetVisualStyle({ seed: track.seed, palette: preview.palette, settings: planetSettings })
        : track.visualStyle || visualStyle
          ? defaultOrbVisualStyle({ seed: track.seed, palette: preview.palette, settings: planetSettings })
          : undefined;

  const previewAura = {
    id: track.id,
    palette: preview.palette,
    seed: track.seed,
    auraName: preview.auraName,
    trackTitle: track.title,
    artistName: track.artist,
    colors: previewPlanet || previewStyle ? vividPlanetAuraColors(preview.colors, track.seed) ?? preview.colors : preview.colors,
    isAnonymous: identity.mode === "anonymous",
    coreShape,
    bands,
    hasVocals,
    visualStyle: previewStyle,
  };

  const pushHistory = () => {
    setHistory((prev) => [...prev, { coreShape, visualStyle, planetSettings, previewNew, lookId }]);
  };

  const handleCancel = () => {
    setCoreShape(cancelCoreShapeEdit(track));
    setVisualStyle(track.visualStyle);
    setPlanetSettings(planetSettingsFromStyle(track.visualStyle));
    setPreviewNew(usesPlanetRenderer(track.visualStyle, track.coreShape));
    setSaveError(null);
    onOpenChange(false);
  };

  const handleRevert = () => {
    const backup = track.previousArtwork;
    if (!backup) return;
    pushHistory();
    setCoreShape(normalizeCoreShape(backup.coreShape));
    setVisualStyle(backup.visualStyle);
    setPlanetSettings(planetSettingsFromStyle(backup.visualStyle));
    setPreviewNew(usesPlanetRenderer(backup.visualStyle, backup.coreShape));
  };

  const handleSave = async () => {
    if (saving) return;
    setSaving(true);
    setSaveError(null);
    try {
      const finalVibe = preview.vibeDescription;
      const savedMoods = persistableMoodTags(moods);
      const patch: Partial<Track> = {
        moods: savedMoods,
        userColorInfluence: influence,
        colorGuided: preview.colorGuided,
        auraName: preview.auraName,
        paletteName: preview.paletteName,
        colors:
          previewPlanet || previewStyle
            ? vividPlanetAuraColors(preview.colors, track.seed) ?? preview.colors
            : preview.colors,
        palette: preview.palette,
        description: preview.description,
        vibeDescription: finalVibe,
        motionKeywords: preview.motionKeywords,
        density: preview.density,
        tempoBand: preview.tempoBand,
        visibilityMode: identity.mode,
        coreShape: normalizeCoreShape(coreShape),
        visualStyle:
          coreShape !== "sphere"
            ? (visualStyle ?? track.visualStyle)
            : previewPlanet
              ? defaultPlanetVisualStyle({
                  seed: track.seed,
                  palette: preview.palette,
                  settings: planetSettings,
                })
              : previewStyle
                ? defaultOrbVisualStyle({
                    seed: track.seed,
                    palette: preview.palette,
                    settings: planetSettings,
                  })
                : undefined,
        previousArtwork:
          !usesPlanetRenderer(track.visualStyle, track.coreShape) && previewPlanet
            ? { coreShape: normalizeCoreShape(track.coreShape), visualStyle: track.visualStyle }
            : track.previousArtwork,
        bands,
        hasVocals,
        influenceSettings: {
          moodTags: savedMoods,
          userColorInfluence: influence,
          vibeNote: vibeNote.trim(),
          visibilityMode: identity.mode,
          updatedAt: new Date().toISOString(),
        },
      };
      const updated: Track = { ...track, ...patch };
      const wasSaved = isAuraSaved(track.id);

      const result = await commitCoreShapeEdit({
        track: updated,
        draft: { coreShape: normalizeCoreShape(coreShape) },
        persistCloud:
          profile && (wasSaved || resolved)
            ? async (next) => {
                const saved = savedAuraFromTrack(next);
                const farmCopy = getSavedAura(next.id);
                await saveAuraToCloud({
                  saved: {
                    ...saved,
                    audioStoragePath:
                      next.audioStoragePath ?? farmCopy?.audioStoragePath ?? track.audioStoragePath,
                    audioFileName: next.audioFileName ?? farmCopy?.audioFileName ?? track.audioFileName,
                    audioMimeType: next.audioMimeType ?? farmCopy?.audioMimeType ?? track.audioMimeType,
                    audioSizeBytes:
                      next.audioSizeBytes ?? farmCopy?.audioSizeBytes ?? track.audioSizeBytes,
                    audioDurationSeconds:
                      next.audioDurationSeconds ??
                      farmCopy?.audioDurationSeconds ??
                      track.audioDurationSeconds,
                    songNote: next.songNote ?? farmCopy?.songNote ?? track.songNote,
                    moodTags: saved.moodTags,
                  },
                  userId: profile.id,
                  visibilityMode: identity.mode,
                  artistProfileId:
                    identity.mode === "artist" ? identity.artistProfileId : null,
                  publicArtistName:
                    identity.mode !== "anonymous" ? resolved?.publicArtistName ?? null : null,
                  publicHandle:
                    identity.mode !== "anonymous" ? resolved?.publicHandle ?? null : null,
                });
              }
            : undefined,
      });

      if (!result.ok) {
        setSaveError("We couldn't save this Aura. Your published Aura is unchanged — try again.");
        toast.error("Couldn't save Aura. Try again.");
        return;
      }

      // commitCoreShapeEdit already wrote the track; keep local patch fields in sync.
      updateTrack(track.id, patch);
      if (wasSaved) saveAuraFromTrack({ ...updated, ...patch });

      toast.success("Aura updated.");
      onApplied?.(result.track);
      onOpenChange(false);
    } catch {
      setSaveError("We couldn't save this Aura. Your edits are still here — try again.");
      toast.error("Couldn't save Aura. Try again.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) handleCancel();
        else onOpenChange(true);
      }}
    >
      <DialogContent className="bg-card/90 backdrop-blur-2xl border-border/60 left-1/2 flex w-[calc(100vw-1.5rem)] max-w-[min(56rem,calc(100vw-1.5rem))] -translate-x-1/2 max-h-[90vh] flex-col overflow-hidden">
        <DialogHeader>
          <DialogTitle className="font-display text-2xl tracking-tight">
            <span className="text-aura-gradient">Edit Aura details</span>
          </DialogTitle>
          <DialogDescription>
            Choose Orb or Planet, then reshape mood, look, vibe, and identity. Changes update the Aura everywhere.
          </DialogDescription>
        </DialogHeader>

        <div className="mt-2 grid min-h-0 flex-1 grid-rows-[auto_minmax(0,1fr)] gap-5 md:grid-cols-[minmax(0,1fr)_260px] md:grid-rows-1">
          <div className="order-2 min-h-0 space-y-5 overflow-y-auto pr-1 md:order-1">
            <div>
              <h3 className="text-[10px] uppercase tracking-[0.28em] text-muted-foreground mb-2">
                Mood
              </h3>
              <MoodPicker
                value={moods}
                onChange={setMoods}
                glowColor={preview.colors?.glow}
                grouped={flags.enableShapeAura}
                swapAtMax={flags.enableShapeAura}
              />
              {flags.enableShapeAura && !track.hasLocalAudio && !track.audioPublicUrl && (
                <p className="mt-2 text-[11px] text-muted-foreground">
                  Source audio isn’t available here, so you can still edit words without a new analysis.
                </p>
              )}
            </div>

            <CoreShapeSelector
              value={coreShape}
              keepShape={track.coreShape}
              onChange={(next) => {
                pushHistory();
                setCoreShape(next);
                if (next !== "sphere") setPreviewNew(false);
              }}
            />

            {previewPlanet && (
              <PlanetStyleControls
                settings={planetSettings}
                lookId={lookId}
                songColors={vividPlanetPalette(preview.colors, track.seed)}
                onLook={(id, settings) => {
                  pushHistory();
                  setLookId(id);
                  setPreviewNew(true);
                  setCoreShape("sphere");
                  setPlanetSettings(settings);
                }}
                onChange={(next) => {
                  pushHistory();
                  setLookId(null);
                  setPlanetSettings(next);
                  setPreviewNew(true);
                }}
              />
            )}

            <div className="flex flex-wrap gap-2">
              {history.length > 0 && (
                <button
                  type="button"
                  className="min-h-11 text-xs underline-offset-4 hover:underline"
                  onClick={() => {
                    const prev = history[history.length - 1];
                    setHistory((stack) => stack.slice(0, -1));
                    if (!prev) return;
                    setCoreShape(prev.coreShape);
                    setVisualStyle(prev.visualStyle);
                    setPlanetSettings(prev.planetSettings);
                    setPreviewNew(prev.previewNew);
                    setLookId(prev.lookId);
                  }}
                >
                  Undo
                </button>
              )}
              {track.previousArtwork && (
                <button
                  type="button"
                  data-testid="revert-artwork"
                  className="min-h-11 text-xs underline-offset-4 hover:underline"
                  onClick={handleRevert}
                >
                  Revert
                </button>
              )}
            </div>

            {!previewPlanet && (
            <BandCustomizer
              value={bands}
              onChange={setBands}
              swatches={preview.colors?.swatches}
              hasVocals={hasVocals}
              onHasVocalsChange={setHasVocals}
            />
            )}

            <div>
              <h3 className="text-[10px] uppercase tracking-[0.28em] text-muted-foreground mb-2">
                Color influence
              </h3>
              <ColorInfluence value={influence} onChange={setInfluence} />
            </div>

            <div>
              <h3 className="text-[10px] uppercase tracking-[0.28em] text-muted-foreground mb-2">
                Vibe note
              </h3>
              <textarea
                value={vibeNote}
                onChange={(e) => setVibeNote(e.target.value.slice(0, 240))}
                rows={3}
                maxLength={240}
                placeholder="Describe what this track feels like…"
                className="w-full rounded-xl bg-background/40 border border-border/60 px-3 py-2 text-sm italic outline-none focus:border-foreground/25 resize-none"
              />
              <div className="mt-1 flex justify-end">
                <span className="text-[10px] tabular-nums text-muted-foreground">
                  {vibeNote.length}/240
                </span>
              </div>
            </div>

            <div>
              <h3 className="text-[10px] uppercase tracking-[0.28em] text-muted-foreground mb-2">
                Public identity
              </h3>
              <IdentitySelector
                value={identity}
                onChange={setIdentity}
                onResolve={setResolved}
              />
            </div>
          </div>

          <aside className="order-1 z-10 shrink-0 space-y-2 overflow-hidden bg-background py-2 text-center md:order-2 md:self-start" data-testid="edit-preview-pin">
            <div className="text-[10px] uppercase tracking-[0.32em] text-muted-foreground">
              Live preview
            </div>
            <div className="grid place-items-center">
              <Aurascope aura={previewAura} size="medium" dimension="min(46vw, 180px)" mode="card" showLabel={false} spinnable />
            </div>
            {coreShape === "sphere" && (
              <LookChoice
                value={previewPlanet ? "planet" : "orb"}
                onChange={(next) => {
                  pushHistory();
                  if (next === "planet") {
                    setPreviewNew(true);
                    setCoreShape("sphere");
                    setVisualStyle(defaultPlanetVisualStyle({ seed: track.seed, settings: planetSettings }));
                  } else {
                    setPreviewNew(false);
                    setVisualStyle(defaultOrbVisualStyle({ seed: track.seed, settings: planetSettings }));
                  }
                }}
              />
            )}
            <div>
              <div className="font-display text-lg">
                <span className="text-aura-gradient">{preview.auraName}</span>
              </div>
              {preview.colors && (
                <div className="mt-2 flex justify-center gap-1.5">
                  {(preview.colors.swatches ?? []).map((c, i) => (
                    <span
                      key={i}
                      className="h-4 w-4 rounded-full ring-1 ring-foreground/15"
                      style={{ background: c }}
                    />
                  ))}
                </div>
              )}
              {preview.paletteName && (
                <div className="mt-2 text-[10px] uppercase tracking-[0.24em] text-muted-foreground">
                  {preview.paletteName}
                </div>
              )}
              {previewVibe && (
                <p className="mt-2 text-[11px] italic text-muted-foreground line-clamp-3">
                  “{previewVibe}”
                </p>
              )}
            </div>
          </aside>
        </div>

        {saveError && (
          <p role="alert" className="text-sm text-destructive" data-testid="core-save-error">
            {saveError}
          </p>
        )}

        <div className="mt-4 flex items-center justify-end gap-2 pt-3 border-t border-border/60">
          <button
            onClick={handleCancel}
            className="inline-flex items-center justify-center rounded-full min-h-11 h-10 px-4 text-sm hover:bg-foreground/5 transition-colors"
          >
            Cancel
          </button>
          <button
            onClick={handleSave}
            disabled={saving}
            className="inline-flex items-center justify-center gap-2 rounded-full min-h-11 h-10 px-5 text-sm font-medium text-primary-foreground bg-aura-gradient disabled:opacity-50"
          >
            {saving ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Sparkles className="h-4 w-4" />
            )}
            {saveError ? "Retry save" : "Save"}
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
