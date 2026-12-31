import { createFileRoute, Link, notFound, useNavigate } from "@tanstack/react-router";
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import type { AudioMetrics } from "@/lib/audioBands";
import { UploadedAuraView } from "@/components/UploadedAuraView";
import { readSongFromUrl, type SongReading } from "@/lib/songContour";
import { isAudioIdentity } from "@/lib/audioSignature";
import { resolveBands } from "@/lib/auraBands";
import { BandDriveInfo } from "@/components/BandDriveInfo";

import { Logo } from "@/components/Logo";
import { OrbVisual } from "@/components/OrbVisual";
import { Aurascope, aurascopeAuraFromTrack } from "@/components/Aurascope";
import { AudioUploadPlayer } from "@/components/AudioUploadPlayer";

import { ShareDialog } from "@/components/ShareDialog";
import { AuraProfileCard } from "@/components/AuraProfileCard";
import { StreamingChips } from "@/components/StreamingLinks";
import { PlatformCard } from "@/components/PlatformCard";
import { getTrack, providerLabel, updateTrack, type Track } from "@/lib/tracks";
import { getSessionAudio } from "@/lib/session";
import { getPersonality, generateAura } from "@/lib/aura";
import { AuraAtmosphere } from "@/components/AuraAtmosphere";
import { ArrowLeft, Bookmark, BookmarkCheck, Trash2, Share2, Sparkles, Layers, Palette, Shuffle } from "lucide-react";
import { isAuraSaved, saveAuraFromTrack, deleteAura as deleteAuraLocal, getSavedAuras, persistDurableAudioLocally } from "@/lib/farm";
import { handlePlanLimit } from "@/lib/upgradePrompt";
import { updateAuraVibe, updateAuraExtra, getPublicAura, deleteAura as deleteAuraCloud, deleteAuraAudio, saveAuraToCloud, auraHasUploadedAudio, publicSafeAudioStoragePath, shouldRenderUploadedAuraView } from "@/lib/cloudAura";
import { useAuth } from "@/hooks/useAuth";
import { getPendingAura } from "@/lib/pendingAura";
import { uploadAuraAudio, getAuraPlayback, retryExpiredAuraPlayback } from "@/lib/audioStorage";
import { AuraStatusControl, AuraStatusBadge } from "@/components/AuraStatusControl";
import { isAuraStatus, type AuraStatus } from "@/lib/auraStatus";
import { getGuestAudio, clearGuestAudio } from "@/lib/guestAudioStore";
import { normalizeCoreShape } from "@/lib/coreShape";
import { readArtworkBackup, readVisualStyle } from "@/lib/visualStyle";
import { persistReturnPath } from "@/lib/authReturnPath";
import { InfluenceAuraDialog } from "@/components/InfluenceAuraDialog";
import { parseSongTimestampSeconds, resolveSongTimestamp } from "@/lib/songTimestamp";
import { findArtistPageSlugForAura } from "@/lib/songShare";
import {
  claimGuestAura,
  guestClaimReturnPath,
  persistClaimIntent,
  shouldAttemptGuestClaim,
  wasAuraClaimed,
} from "@/lib/guestClaim";

// Heavy export dialogs (html-to-image) load only when opened.
const StoryPreviewDialog = lazy(() =>
  import("@/components/StoryPreviewDialog").then((m) => ({ default: m.StoryPreviewDialog })),
);
import { AuraRevealHero } from "@/components/AuraRevealHero";
const AuraShareDialog = lazy(() =>
  import("@/components/AuraShareDialog").then((m) => ({ default: m.AuraShareDialog })),
);
import { AddToAuracleDialog } from "@/components/AddToAuracleDialog";
import { EditPaletteDialog } from "@/components/EditPaletteDialog";
import { flags } from "@/lib/featureFlags";
import { computeAuraTraits } from "@/lib/auraTraits";
import { TraitSheet } from "@/components/TraitSheet";
import { SongPersonalityProfilePending } from "@/components/SongPersonalityProfile";
import { TraitProvenance } from "@/components/TraitProvenance";
import { AuraSocialBar } from "@/components/AuraSocialBar";
import { generateAuraInsight } from "@/lib/auraInsight.functions";
import { isAuraInsight, type AuraInsight } from "@/lib/auraInsight";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";

export const Route = createFileRoute("/aura/$id")({
  validateSearch: (
    s: Record<string, unknown>,
  ): { claim?: "1"; reveal?: "1"; t?: number } => {
    const t = parseSongTimestampSeconds(s.t);
    return {
      ...(s.claim === "1" || s.claim === 1 ? { claim: "1" as const } : {}),
      ...(s.reveal === "1" || s.reveal === 1 ? { reveal: "1" as const } : {}),
      ...(t != null ? { t } : {}),
    };
  },
  loader: async ({ params }) => {
    // Best-effort SSR meta — never throws so guest/local-only Auras still render.
    try {
      const row = await getPublicAura(params.id);
      if (!row) return { seo: null };
      const extra = (row.extra ?? {}) as { coverUrl?: string };
      const anon = row.visibility_mode === "anonymous";
      const artist = anon ? "Anonymous Artist" : row.public_artist_name ?? "";
      return {
        seo: {
          title: `${row.track_title}${artist ? ` · ${artist}` : ""} — Auragram`,
          description:
            row.vibe_description ||
            row.aura_description ||
            `A living Aura for "${row.track_title}" on Auragram.`,
          image: extra.coverUrl ?? null,
        },
      };
    } catch {
      return { seo: null };
    }
  },
  head: ({ params, loaderData }) => {
    const d = loaderData as { seo: { title: string; description: string; image: string | null } | null } | undefined;
    const title = d?.seo?.title ?? `Aura on Auragram`;
    const description =
      d?.seo?.description ??
      "A living link for this track. Listen, watch, and open it on your favorite platform.";
    const url = `https://auragrams.lovable.app/aura/${params.id}`;
    const meta: Array<Record<string, string>> = [
      { title },
      { name: "description", content: description },
      { property: "og:title", content: title },
      { property: "og:description", content: description },
      { property: "og:type", content: "music.song" },
      { property: "og:url", content: url },
      { name: "twitter:card", content: d?.seo?.image ? "summary_large_image" : "summary" },
      { name: "twitter:title", content: title },
      { name: "twitter:description", content: description },
    ];
    if (d?.seo?.image) {
      meta.push({ property: "og:image", content: d.seo.image });
      meta.push({ name: "twitter:image", content: d.seo.image });
    }
    const jsonLd: Record<string, unknown> = {
      "@context": "https://schema.org",
      "@type": "MusicRecording",
      name: title.split(" — ")[0],
      description,
      url,
    };
    if (d?.seo?.image) jsonLd.image = d.seo.image;
    return {
      meta,
      links: [{ rel: "canonical", href: url }],
      scripts: [{ type: "application/ld+json", children: JSON.stringify(jsonLd) }],
    };
  },
  component: AuraPage,
  notFoundComponent: () => (
    <div className="min-h-screen grid place-items-center text-center px-6">
      <div>
        <h1 className="font-display text-3xl">This Aura is private or unavailable</h1>
        <p className="mt-2 text-muted-foreground">
          The link may be wrong, or the artist hasn't shared this Aura.
        </p>
        <Link
          to="/create"
          className="mt-6 inline-flex items-center gap-2 rounded-full px-5 h-11 text-sm bg-aura-gradient text-primary-foreground"
        >
          Create an Aura <ArrowLeft className="h-4 w-4 rotate-180" />
        </Link>
      </div>
    </div>
  ),
});

function AuraPage() {
  const { id } = Route.useParams();
  const { claim, reveal, t: timestampQuery } = Route.useSearch();
  const nav = useNavigate();
  const { profile, user } = useAuth();
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [claiming, setClaiming] = useState(false);
  const [claimFailed, setClaimFailed] = useState(false);
  const [claimAttempt, setClaimAttempt] = useState(0);
  const [track, setTrack] = useState<Track | null | undefined>(undefined);
  const [ownerUserId, setOwnerUserId] = useState<string | null>(null);
  const [auraStatus, setAuraStatus] = useState<AuraStatus | null>(null);
  const [audioState, setAudioState] = useState<"idle" | "loading" | "ready" | "unavailable">("idle");
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const playbackRetriedRef = useRef(false);
  const [playing, setPlaying] = useState(false);
  const [saved, setSaved] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [auraShareOpen, setAuraShareOpen] = useState(false);
  const [storyOpen, setStoryOpen] = useState(false);
  const [auracleOpen, setAuracleOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [influenceOpen, setInfluenceOpen] = useState(false);
  const [playbackTime, setPlaybackTime] = useState(0);
  const [playbackDuration, setPlaybackDuration] = useState(0);
  const [artistPageSlug, setArtistPageSlug] = useState<string | null>(null);
  const [insight, setInsight] = useState<AuraInsight | null>(null);
  const [insightState, setInsightState] = useState<"idle" | "loading" | "ready" | "failed">("idle");
  // Tempo, key and contour re-read from the audio for Auras without an identity.
  const [reading, setReading] = useState<SongReading | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const metricsRef = useRef<React.MutableRefObject<AudioMetrics> | null>(null);
  const [, force] = useState(0);
  // Capture reveal intent once, then strip the URL param so refresh doesn't re-trigger.
  const [revealActive] = useState(() => reveal === "1");
  useEffect(() => {
    if (reveal === "1") {
      nav({
        to: "/aura/$id",
        params: { id },
        search: {
          ...(claim ? { claim } : {}),
          ...(timestampQuery != null ? { t: timestampQuery } : {}),
        },
        replace: true,
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    let cancelled = false;
    playbackRetriedRef.current = false;
    const t = getTrack(id);
    setTrack(t ?? undefined);
    setSaved(isAuraSaved(id));
    setOwnerUserId(null);
    setArtistPageSlug(null);

    // Priority: local public URL → session blob (just uploaded) → legacy data URL → IDB guest blob
    if (t?.audioPublicUrl) {
      setAudioUrl(t.audioPublicUrl);
    } else {
      const session = getSessionAudio(id);
      if (session?.audioUrl) {
        setAudioUrl(session.audioUrl);
      } else if (t?.audioDataUrl) {
        setAudioUrl(t.audioDataUrl);
      } else {
        setAudioUrl(null);
        getGuestAudio(id)
          .then((entry) => {
            if (!cancelled && entry) setAudioUrl(entry.audioUrl);
          })
          .catch(() => {});
      }
    }

    // Always attempt cloud hydration to learn ownership and fill missing fields.
    (async () => {
      try {
        const row = await getPublicAura(id);
        if (cancelled) return;
        if (!row) {
          if (!t) setTrack(null);
          return;
        }
        setOwnerUserId(row.user_id);
        setAuraStatus(isAuraStatus(row.status) ? row.status : "draft");
        setAudioState((prev) => (prev === "ready" ? prev : "loading"));
        // Authorized playback: the endpoint checks status/ownership server-side.
        const playback = await getAuraPlayback(row.id);
        if (cancelled) return;
        if ("url" in playback) {
          setAudioUrl((prev) => prev ?? playback.url);
          setAudioState("ready");
        } else {
          setAudioState((prevState) => (prevState === "ready" ? prevState : "unavailable"));
        }
        // Read back what was saved with the Aura: its audio identity, the
        // creator's note and the look of the orb.
        const extra = (row.extra ?? {}) as {
          audioIdentity?: unknown;
          songNote?: string | null;
          keyConfidence?: number;
          keyDetected?: boolean | null;
          coreShape?: unknown;
          soundMeasurements?: Track["soundMeasurements"];
          previousArtwork?: Track["previousArtwork"];
        };
        const uploaded = auraHasUploadedAudio(row);
        const ownerPath = publicSafeAudioStoragePath(row, profile?.id);
        if (t && uploaded && (!t.hasLocalAudio || (ownerPath && !t.audioStoragePath))) {
          const audioPatch = {
            hasLocalAudio: true,
            sourceType: (row.source_type as Track["sourceType"]) ?? t.sourceType ?? "upload",
            audioFileName: t.audioFileName ?? row.audio_file_name ?? undefined,
            audioMimeType: t.audioMimeType ?? row.audio_mime_type ?? undefined,
            audioDurationSeconds: t.audioDurationSeconds ?? row.audio_duration_seconds ?? undefined,
            ...(ownerPath
              ? {
                  audioStoragePath: ownerPath,
                  audioSizeBytes: t.audioSizeBytes ?? row.audio_size_bytes ?? undefined,
                }
              : {}),
          };
          updateTrack(id, audioPatch);
          persistDurableAudioLocally(id, audioPatch);
          setTrack((prev) => (prev ? { ...prev, ...audioPatch } : prev));
        }
        const visual = (row.visual_style ?? {}) as {
          palette?: string;
          seed?: number;
          hasVocals?: boolean;
          bands?: unknown;
          tempoBand?: string;
          density?: string;
          coreShape?: unknown;
          version?: unknown;
          renderer?: unknown;
        };
        const cloudIdentity = isAudioIdentity(extra.audioIdentity) ? extra.audioIdentity : undefined;
        const cloudNote = extra.songNote || undefined;
        const cloudShape = visual.coreShape ?? extra.coreShape;
        if (
          t &&
          ((cloudIdentity && !t.audioIdentity) ||
            (cloudNote && cloudNote !== t.songNote) ||
            cloudShape ||
            extra.soundMeasurements ||
            readVisualStyle(visual))
        ) {
          setTrack((prev) =>
            prev
              ? {
                  ...prev,
                  audioIdentity: prev.audioIdentity ?? cloudIdentity,
                  songNote: cloudNote ?? prev.songNote,
                  // Keep published Core, moods, palette, and artwork if analysis re-runs.
                  coreShape: prev.coreShape ?? normalizeCoreShape(cloudShape),
                  visualStyle: prev.visualStyle ?? readVisualStyle(visual),
                  previousArtwork: prev.previousArtwork ?? readArtworkBackup(extra.previousArtwork),
                  moods: prev.moods?.length ? prev.moods : prev.moods,
                  colors: prev.colors ?? prev.colors,
                  palette: prev.palette,
                  bands: prev.bands ?? prev.bands,
                  soundMeasurements: prev.soundMeasurements ?? extra.soundMeasurements ?? undefined,
                }
              : prev,
          );
        }
        if (!t) {
          const shell = {
            id: row.id,
            title: row.track_title,
            artist: row.public_artist_name ?? "Unknown",
            artistHandle: row.public_handle ?? "artist",
            seed: Number(visual.seed ?? 0),
            hasVocals: visual.hasVocals !== false,
            bands: visual.bands ? resolveBands(visual.bands) : undefined,
            tempoBand: visual.tempoBand,
            density: visual.density,
            musicalKey: row.detected_key ?? undefined,
            keyConfidence: typeof extra.keyConfidence === "number" ? extra.keyConfidence : undefined,
            keyDetected: extra.keyDetected ?? undefined,
            audioIdentity: cloudIdentity,
            songNote: cloudNote,
            createdAt: new Date(row.created_at).getTime(),
            moods: row.mood_tags ?? [],
            palette: (((visual.palette ?? row.palette_name) as Track["palette"]) ?? "amethyst"),
            auraName: row.aura_name ?? row.track_title,
            energy: Number(row.energy_level ?? 0.6),
            description: row.aura_description ?? "",
            hasLocalAudio: uploaded,
            audioPublicUrl: undefined,
            audioStoragePath: ownerPath,
            audioFileName: row.audio_file_name ?? undefined,
            audioMimeType: row.audio_mime_type ?? undefined,
            audioSizeBytes: ownerPath ? (row.audio_size_bytes ?? undefined) : undefined,
            audioDurationSeconds: row.audio_duration_seconds ?? undefined,
            sourceType: (row.source_type as Track["sourceType"]) ?? (uploaded ? "upload" : undefined),
            platformUrl: row.platform_url ?? undefined,
            embedUrl: row.embed_url ?? undefined,
            colors: (row.color_palette as Track["colors"]) ?? undefined,
            paletteName: row.palette_name ?? undefined,
            vibeDescription: row.vibe_description ?? undefined,
            visibilityMode: row.visibility_mode,
            coreShape: normalizeCoreShape(visual.coreShape ?? extra.coreShape),
            visualStyle: readVisualStyle(visual),
            previousArtwork: readArtworkBackup(extra.previousArtwork),
            soundMeasurements: extra.soundMeasurements ?? undefined,
          } as Track;
          setTrack(shell);
        }
      } catch {
        if (!t && !cancelled) setTrack(null);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [id, profile?.id]);

  // Track which Aura is the guest pending one (for Save CTA / claim flow).
  useEffect(() => {
    setPendingId(getPendingAura()?.id ?? null);
  }, [id, user?.id]);

  useEffect(() => {
    let cancelled = false;
    setArtistPageSlug(null);
    if (!ownerUserId) return;
    void findArtistPageSlugForAura({ auraId: id, ownerUserId }).then((slug) => {
      if (!cancelled) setArtistPageSlug(slug);
    });
    return () => {
      cancelled = true;
    };
  }, [id, ownerUserId]);

  // Load the saved insight. Uploaded tracks are described only by their own
  // audio and their creator, so nothing is generated for them here.
  const trackKnown = track !== undefined;
  const isUploadTrack = shouldRenderUploadedAuraView(track ?? {});
  useEffect(() => {
    if (!id || !trackKnown) return;
    let cancelled = false;
    setInsight(null);
    setInsightState("loading");
    (async () => {
      try {
        const { data: row } = await supabase
          .from("auras")
          .select("insight")
          .eq("id", id)
          .maybeSingle();
        if (cancelled) return;
        if (row && isAuraInsight(row.insight)) {
          setInsight(row.insight as AuraInsight);
          setInsightState("ready");
          return;
        }
        if (isUploadTrack) {
          setInsightState("idle");
          return;
        }
        // Row missing insight (or row not in cloud yet) — try to generate.
        const res = await generateAuraInsight({ data: { auraId: id } });
        if (cancelled) return;
        if (res.insight) {
          setInsight(res.insight);
          setInsightState("ready");
        } else {
          setInsightState("failed");
        }
      } catch {
        if (!cancelled) setInsightState("failed");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [id, trackKnown, isUploadTrack]);

  // Auras saved before audio identities get their waveform and details by
  // listening to the audio again. Nothing saved is changed.
  const needsReading = isUploadTrack && !track?.audioIdentity;
  const tooLargeToRead = (track?.audioSizeBytes ?? 0) > 40 * 1024 * 1024;
  useEffect(() => {
    setReading(null);
    if (!needsReading || !audioUrl || tooLargeToRead) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      void readSongFromUrl(audioUrl, controller.signal).then((r) => {
        if (!controller.signal.aborted) setReading(r);
      });
    }, 700);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [needsReading, audioUrl, tooLargeToRead]);

  const retryInsight = async () => {
    setInsightState("loading");
    try {
      const res = await generateAuraInsight({ data: { auraId: id } });
      if (res.insight) {
        setInsight(res.insight);
        setInsightState("ready");
      } else {
        setInsightState("failed");
        toast.error("Couldn't write the story just now — try again in a moment.");
      }
    } catch {
      setInsightState("failed");
      toast.error("Couldn't write the story just now — try again in a moment.");
    }
  };

  // Claim flow: after sign-in, push the local guest Aura to cloud.
  // Query `claim=1` is a hint; persisted claim intent survives OAuth,
  // email verification, onboarding, refresh, and a dropped query string.
  useEffect(() => {
    if (!profile?.id || !user?.id) return;
    if (!shouldAttemptGuestClaim({ auraId: id, claimQuery: claim, signedIn: true })) {
      const pending = getPendingAura();
      if (claim === "1" && !wasAuraClaimed(id) && (!pending || pending.id !== id)) {
        toast.error("This guest Aura is no longer available to save. Create a new one to continue.");
        nav({ to: "/aura/$id", params: { id }, search: {}, replace: true });
      }
      return;
    }
    persistClaimIntent(id);
    persistReturnPath(guestClaimReturnPath(id));
    let cancelled = false;
    setClaiming(true);
    setClaimFailed(false);
    (async () => {
      const result = await claimGuestAura({
        auraId: id,
        claimQuery: claim ?? "1",
        signedIn: true,
        getTrack,
        getSaved: (auraId) => getSavedAuras().find((a) => a.id === auraId),
        recoverAudio: async (auraId) => {
          const session = getSessionAudio(auraId);
          if (session?.file) return session.file;
          const guest = await getGuestAudio(auraId);
          return guest?.file ?? null;
        },
        uploadAudio: async (file, track) => {
          const uploaded = await uploadAuraAudio({
            authUserId: user.id,
            auraId: id,
            file,
            rawRecording: track.sourceType === "raw_recording",
          });
          return uploaded;
        },
        saveToCloud: async (saved) => {
          await saveAuraToCloud({
            saved,
            userId: profile.id,
            visibilityMode: "username",
            artistProfileId: null,
            publicArtistName: profile.display_name ?? profile.username ?? null,
            publicHandle: profile.username ?? null,
          });
        },
        clearAudio: clearGuestAudio,
      });
      if (result.status === "claimed") {
        if (!cancelled) {
          setPendingId(null);
          setClaiming(false);
        }
        toast.success("Saved to My Auras. Let's build your AuraLink.");
        nav({ to: "/auralink/create", replace: true });
        return;
      }
      if (cancelled) return;
      setClaiming(false);
      if (result.status === "failed") {
        setClaimFailed(true);
        if (!handlePlanLimit(new Error(result.reason))) toast.error(result.reason);
        return;
      }
      if (result.reason === "expired") {
        toast.error("This guest Aura expired before it could be saved. Create a new one to continue.");
        nav({ to: "/create", replace: true });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [claim, profile?.id, profile?.username, profile?.display_name, user?.id, id, nav, claimAttempt]);

  if (track === undefined) {
    return (
      <div className="min-h-screen grid place-items-center">
        <OrbVisual size={140} className="opacity-60" />
      </div>
    );
  }
  if (track === null) throw notFound();

  const url = typeof window !== "undefined" ? window.location.href : "";
  const p = getPersonality(track.palette);
  const isUpload = shouldRenderUploadedAuraView(track);
  const platformName = providerLabel(track.provider);
  const isOwner = !!profile?.id && (ownerUserId === null || ownerUserId === profile.id);

  const handleSave = () => {
    try {
      saveAuraFromTrack(track);
      setSaved(true);
      toast.success("Aura added to My Auras.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not save this Aura on this device. Free some storage and try again.");
    }
  };

  const handleDelete = async () => {
    if (isOwner) {
      try {
        await deleteAuraCloud(track.id, profile?.id);
      } catch (e) {
        console.error(e);
        toast.error("Couldn't remove from cloud. Removed locally.");
      }
      try {
        await deleteAuraAudio(track.audioStoragePath);
      } catch (e) {
        console.error("audio delete failed", e);
        toast.warning("Aura deleted, but the audio file couldn't be removed. Try again later.");
      }
    }
    deleteAuraLocal(track.id);
    toast.success("Aura deleted.");
    nav({ to: "/farm" });
  };

  const shufflePalette = () => {
    if (!track) return null;
    const gen = generateAura({
      id: track.id + "-shuffle-" + Date.now() + "-" + Math.random().toString(36).slice(2, 6),
      title: track.title,
      artist: track.artist,
      moods: track.moods,
      detectedKey: track.detectedKey ?? null,
      pitchCenter: track.pitchCenter ?? null,
      energyOverride: track.energy,
      sourceType: track.sourceType,
      userColorInfluence: track.userColorInfluence,
    });
    updateTrack(track.id, { colors: gen.colors, paletteName: gen.paletteName });
    setTrack({ ...track, colors: gen.colors, paletteName: gen.paletteName });
    if (saved) {
      saveAuraFromTrack({ ...track, colors: gen.colors, paletteName: gen.paletteName });
    }
    return { colors: gen.colors, name: gen.paletteName };
  };

  const dialogs = (
    <>
        <Suspense fallback={null}>
          {storyOpen && (
            <StoryPreviewDialog track={track} open={storyOpen} onOpenChange={setStoryOpen} />
          )}
          {auraShareOpen && (
            <AuraShareDialog
              track={track}
              insight={
                // An uploaded track keeps its own Aura name and its creator's words.
                isUpload
                  ? {
                      emotionalDNA: [],
                      personalityTraits: [],
                      visualMeaning: "",
                      ...insight,
                      auraName: track.auraName,
                      story: track.songNote ?? insight?.story,
                    }
                  : insight
              }
              shareUrl={url}
              auraStatus={auraStatus}
              artistPageSlug={artistPageSlug}
              isOwner={isOwner}
              currentTimeSec={playbackTime}
              durationSec={playbackDuration || track.audioDurationSeconds || 0}
              onChooseAudience={
                isOwner && auraStatus === "draft"
                  ? () => {
                      setAuraShareOpen(false);
                      setShareOpen(true);
                    }
                  : undefined
              }
              open={auraShareOpen}
              onOpenChange={setAuraShareOpen}
            />
          )}
        </Suspense>
        <AddToAuracleDialog
          auraId={track.id}
          open={auracleOpen}
          onOpenChange={setAuracleOpen}
        />
        {track.colors && (
          <EditPaletteDialog
            open={paletteOpen}
            onOpenChange={setPaletteOpen}
            initialColors={track.colors}
            generatedColors={track.colors}
            initialName={track.paletteName}
            onSave={(next, name) => {
              updateTrack(track.id, { colors: next, paletteName: name });
              setTrack({ ...track, colors: next, paletteName: name });
            }}
            onShuffle={() => {
              const gen = generateAura({
                id: track.id + "-shuffle-" + Date.now() + "-" + Math.random().toString(36).slice(2, 6),
                title: track.title,
                artist: track.artist,
                moods: track.moods,
                detectedKey: track.detectedKey ?? null,
                pitchCenter: track.pitchCenter ?? null,
                energyOverride: track.energy,
                sourceType: track.sourceType,
                userColorInfluence: track.userColorInfluence,
              });
              return { colors: gen.colors, name: gen.paletteName };
            }}
          />
        )}
    </>
  );

  if (isUpload) {
    const isGuestCreator = !user && pendingId === id;
    // The creator's own words: their note, or the story they wrote earlier.
    const note = track.songNote ?? insight?.story ?? "";
    const saveNote = async (text: string) => {
      const songNote = text || undefined;
      updateTrack(track.id, { songNote });
      setTrack({ ...track, songNote });
      if (!ownerUserId || ownerUserId !== profile?.id) return;
      try {
        await updateAuraExtra(track.id, { songNote: songNote ?? null });
        toast.success("Note saved");
      } catch {
        toast.error("Your note is saved on this device, but not to your account. Try again.");
      }
    };
    return (
      <UploadedAuraView
        track={track}
        audioUrl={audioUrl}
        audioLoading={audioState === "loading"}
        reading={reading}
        reveal={revealActive}
        isOwner={isOwner}
        isGuestCreator={isGuestCreator}
        claiming={claiming}
        claimFailed={claimFailed}
        onRetryClaim={() => setClaimAttempt((n) => n + 1)}
        saved={saved}
        auraStatus={ownerUserId ? auraStatus : null}
        note={note}
        canEditNote={isOwner || isGuestCreator}
        onSaveNote={saveNote}
        onSave={handleSave}
        onShare={() => setAuraShareOpen(true)}
        onShareCard={() => setAuraShareOpen(true)}
        onEditStyling={() => setInfluenceOpen(true)}
        startAtSec={resolveSongTimestamp(
          timestampQuery,
          playbackDuration || track.audioDurationSeconds || track.audioIdentity?.durationSec,
        )}
        onPlaybackTime={(seconds, duration) => {
          setPlaybackTime(seconds);
          if (duration) setPlaybackDuration(duration);
        }}
        onShuffle={
          track.colors
            ? () => {
                if (shufflePalette()) toast.success("Palette shuffled");
              }
            : undefined
        }
        onEditPalette={
          flags.enableEditPalette && saved && track.colors ? () => setPaletteOpen(true) : undefined
        }
        onAddToAuracle={flags.enableAuracle ? () => setAuracleOpen(true) : undefined}
        onStory={flags.enableStoryExport ? () => setStoryOpen(true) : undefined}
        onDelete={handleDelete}
        onPlaybackError={() => {
          if (playbackRetriedRef.current) {
            setAudioState("unavailable");
            return;
          }
          playbackRetriedRef.current = true;
          void retryExpiredAuraPlayback(id).then((res) => {
            if ("url" in res) {
              setAudioUrl(res.url);
              setAudioState("ready");
            } else {
              setAudioState("unavailable");
            }
          });
        }}
        statusControl={
          isOwner && auraStatus && ownerUserId === profile?.id ? (
            <AuraStatusControl auraId={track.id} status={auraStatus} onChange={setAuraStatus} />
          ) : undefined
        }
        social={
          ownerUserId && auraStatus !== "draft" ? (
            <AuraSocialBar auraId={track.id} ownerId={ownerUserId} />
          ) : undefined
        }
        dialogs={
          <>
            <ShareDialog
              track={track}
              url={url}
              saved={saved}
              onSave={handleSave}
              open={shareOpen}
              onOpenChange={setShareOpen}
              hideTrigger
              auraStatus={ownerUserId ? auraStatus : null}
              isOwner={isOwner}
              onStatusChange={setAuraStatus}
              onArtworkExport={() => setAuraShareOpen(true)}
            />
            {dialogs}
            <InfluenceAuraDialog
              track={track}
              open={influenceOpen}
              onOpenChange={setInfluenceOpen}
              onApplied={(next) => setTrack(next)}
            />
          </>
        }
      />
    );
  }

  return (
    <div className="min-h-screen flex flex-col relative overflow-hidden">
      <AuraAtmosphere personality={p} />

      <header className="px-5 sm:px-8 pt-5 sm:pt-7 flex items-center justify-between gap-3">
        <Link to="/" className="hover:opacity-80 transition-opacity">
          <Logo />
        </Link>
        <div className="flex items-center gap-2 flex-wrap justify-end">
          {isOwner && (saved ? (
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <button
                  aria-label="Delete from My Auras"
                  className="inline-flex items-center gap-2 rounded-full glass px-3 sm:px-4 h-10 text-xs sm:text-sm hover:bg-foreground/10 transition-colors"
                >
                  <Trash2 className="h-4 w-4" />
                  <span className="hidden sm:inline">Delete</span>
                </button>
              </AlertDialogTrigger>
              <AlertDialogContent className="bg-card/85 backdrop-blur-2xl border-border/60">
                <AlertDialogHeader>
                  <AlertDialogTitle>Delete this Aura?</AlertDialogTitle>
                  <AlertDialogDescription>
                    This removes the Aura from My Auras and your cloud library.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Cancel</AlertDialogCancel>
                  <AlertDialogAction onClick={handleDelete}>Delete</AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          ) : (
            <button
              onClick={handleSave}
              className="inline-flex items-center gap-2 rounded-full glass px-3 sm:px-4 h-10 text-xs sm:text-sm hover:bg-foreground/10 transition-colors"
            >
              <Bookmark className="h-4 w-4" />
              <span className="hidden sm:inline">Save to My Auras</span>
            </button>
          ))}
          {isOwner && saved && (
            <span className="hidden sm:inline-flex items-center gap-1.5 rounded-full glass px-3 h-10 text-xs text-foreground/80">
              <BookmarkCheck className="h-3.5 w-3.5" /> Saved
            </span>
          )}
          {isOwner && auraStatus && <AuraStatusBadge status={auraStatus} />}
          <ShareDialog
            track={track}
            url={url}
            saved={saved}
            onSave={handleSave}
            open={shareOpen}
            onOpenChange={setShareOpen}
            auraStatus={auraStatus}
            isOwner={isOwner}
            onStatusChange={setAuraStatus}
            onArtworkExport={() => setAuraShareOpen(true)}
          />
        </div>
      </header>

      <main className="flex-1 flex flex-col items-center justify-center px-6 py-10 text-center">
        {/* SEO/a11y primary heading (visually hidden — animated hero renders the styled title) */}
        <h1 className="sr-only">{track.title}{track.artist ? ` — ${track.artist}` : ""}</h1>
        {/* Cinematic reveal hero: eyebrow · Aura Name · song · pull-quote */}
        <div className="w-full animate-fade-up">
          <AuraRevealHero
            auraName={insight?.auraName || track.auraName}
            trackTitle={track.title}
            artist={track.artist}
            colors={track.colors}
            insight={insight}
            vibeLine={track.vibeDescription}
            reveal={revealActive}
          />
        </div>

        <div
          className={`relative mt-8 ${revealActive ? "animate-orb-ignite" : "animate-fade-up"}`}
          style={revealActive ? { animationDelay: "300ms" } : undefined}
        >
          <Aurascope
            aura={aurascopeAuraFromTrack(track)}
            size="large"
            mode="full"
            isPlaying={playing}
            spinnable
            audioAnalysisData={{
              analyser: analyserRef,
              metricsRef: metricsRef.current ?? undefined,
            }}
            showLabel={false}
          />
        </div>

        <div className="mt-4 w-full max-w-md animate-fade-up">
          <BandDriveInfo bands={track.bands} hasVocals={track.hasVocals !== false} />
        </div>


        <div className="mt-6 w-full animate-fade-up">
          {audioUrl ? (
            <AudioUploadPlayer
              src={audioUrl}
              palette={track.palette}
              fileMeta={
                track.audioFileName
                  ? {
                      name: track.audioFileName,
                      type: track.audioMimeType ?? "audio/*",
                      size: track.audioSizeBytes ?? 0,
                    }
                  : null
              }
              onPlayingChange={setPlaying}
              onAnalyserReady={(a) => {
                analyserRef.current = a;
                force((n) => n + 1);
              }}
              onMetricsReady={(m) => {
                metricsRef.current = m;
                force((n) => n + 1);
              }}
            />
          ) : audioState === "loading" ? (
            <div className="mx-auto w-full max-w-md text-center">
              <div className="glass-strong rounded-2xl px-5 py-6">
                <p className="text-sm text-muted-foreground">Preparing playback…</p>
              </div>
            </div>
          ) : isUpload ? (
            <div className="mx-auto w-full max-w-md text-center">
              <div className="glass-strong rounded-2xl px-5 py-6">
                <p className="text-sm text-foreground/90">
                  {track.sourceType === "raw_recording"
                    ? "This Raw Aura recording is no longer available. Record again to restore playback."
                    : "This uploaded audio is no longer available. Reupload to restore playback."}
                </p>
                <Link
                  to="/create"
                  className="mt-4 inline-flex items-center gap-2 rounded-full px-5 h-10 text-xs bg-aura-gradient text-primary-foreground"
                >
                  {track.sourceType === "raw_recording" ? "Record again" : "Upload again"}
                </Link>
              </div>
            </div>
          ) : track.embedUrl ? (
            <div className="mx-auto w-full max-w-md">
              <div className="glass-strong rounded-2xl overflow-hidden">
                <iframe
                  title={`${track.title} player`}
                  src={track.embedUrl}
                  allow="autoplay; encrypted-media; fullscreen; picture-in-picture; clipboard-write"
                  loading="lazy"
                  className="w-full"
                  style={{
                    height:
                      track.provider === "spotify"
                        ? 152
                        : track.provider === "soundcloud"
                          ? 140
                          : track.provider === "apple"
                            ? 175
                            : 200,
                    border: 0,
                    background: "transparent",
                    colorScheme: "normal",
                  }}
                />
              </div>
              {track.streamUrl && (
                <a
                  href={track.streamUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="mt-3 block text-center text-[11px] uppercase tracking-[0.24em] text-muted-foreground hover:text-foreground transition-colors"
                >
                  Open on {platformName} ↗
                </a>
              )}
            </div>
          ) : track.streamUrl ? (
            <PlatformCard
              platformName={platformName}
              url={track.streamUrl}
              provider={track.provider}
            />
          ) : null}
        </div>

        {insightState === "loading" ? (
          <div className="mt-10">
            <SongPersonalityProfilePending />
          </div>
        ) : insightState === "failed" && isOwner ? (
          <div className="mt-10">
            <SongPersonalityProfilePending canRetry onRetry={retryInsight} />
          </div>
        ) : null}

        <TraitSheet traits={computeAuraTraits(track)} reveal={revealActive} />

        <div className="mt-6">
          <TraitProvenance />
        </div>



        {claimFailed && (
          <div className="mt-4 mx-auto max-w-md text-center" role="alert">
            <p className="text-sm text-foreground">This Aura is still on this device. Saving to your account did not finish.</p>
            <button
              type="button"
              className="mt-2 inline-flex min-h-11 items-center justify-center rounded-full border border-border/70 px-4 text-sm"
              onClick={() => setClaimAttempt((n) => n + 1)}
            >
              Retry save
            </button>
          </div>
        )}

        {/* Primary action row */}
        <div className="mt-6 w-full max-w-md mx-auto animate-fade-up grid grid-cols-2 gap-2 sm:grid-cols-3">
          {!user && pendingId === id ? (
            <Link
              to="/auth"
              search={{ mode: "signup", redirect: `/aura/${id}?claim=1` }}
              onClick={() => {
                persistClaimIntent(id);
                persistReturnPath(`/aura/${id}?claim=1`);
              }}
              className="col-span-2 sm:col-span-3 inline-flex items-center justify-center gap-2 rounded-full h-12 text-sm font-medium text-primary-foreground bg-aura-gradient shadow-[0_0_40px_-10px_oklch(0.7_0.2_310/0.9)]"
            >
              <Bookmark className="h-4 w-4" />
              {claiming ? "Saving…" : "Save this Aura"}
            </Link>
          ) : isOwner ? (
            <>
              {saved ? (
                <button
                  onClick={() => toast.message("Already in My Auras")}
                  className="col-span-2 sm:col-span-1 inline-flex items-center justify-center gap-2 rounded-full h-12 text-sm font-medium glass-strong text-foreground/90"
                >
                  <BookmarkCheck className="h-4 w-4" /> Saved
                </button>
              ) : (
                <button
                  onClick={handleSave}
                  className="col-span-2 sm:col-span-1 inline-flex items-center justify-center gap-2 rounded-full h-12 text-sm font-medium text-primary-foreground bg-aura-gradient shadow-[0_0_40px_-10px_oklch(0.7_0.2_310/0.9)]"
                >
                  <Bookmark className="h-4 w-4" /> Save this Aura
                </button>
              )}
              <button
                onClick={() => setShareOpen(true)}
                className="inline-flex items-center justify-center gap-2 rounded-full h-12 text-sm font-medium glass hover:bg-foreground/10 transition-colors"
              >
                <Share2 className="h-4 w-4" /> Copy song link
              </button>
              <button
                onClick={() => setAuraShareOpen(true)}
                className="inline-flex items-center justify-center gap-2 rounded-full h-12 text-sm font-medium glass hover:bg-foreground/10 transition-colors"
              >
                <Sparkles className="h-4 w-4" /> Share
              </button>
              {flags.enableStoryExport && (
              <button
                onClick={() => setStoryOpen(true)}
                className="col-span-2 sm:col-span-3 inline-flex items-center justify-center gap-2 rounded-full h-10 text-xs font-medium glass hover:bg-foreground/10 transition-colors text-muted-foreground"
              >
                <Sparkles className="h-3.5 w-3.5" /> Legacy Story Preview
              </button>
              )}
            </>
          ) : null}
        </div>

        {!user && pendingId === id && (
          <p className="mt-3 text-xs text-muted-foreground max-w-md mx-auto animate-fade-up">
            Unsaved Auras are deleted after 72 hours. Save yours to keep it, then continue to artist page setup.
          </p>
        )}

        {isOwner && auraStatus === "draft" && (
          <p className="mt-3 text-xs text-muted-foreground max-w-md mx-auto animate-fade-up">
            Saved as a private draft — only you can see it. Choose who can see it below.
          </p>
        )}

        {/* Secondary actions — owner only */}
        {isOwner && (
        <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
          {flags.enableAuracle && (
          <button
            onClick={() => setAuracleOpen(true)}
            className="inline-flex items-center justify-center gap-2 rounded-full glass px-4 h-9 text-xs hover:bg-foreground/10 transition-colors text-muted-foreground hover:text-foreground"
          >
            <Layers className="h-3.5 w-3.5" /> Add to Auracle
          </button>
          )}
          {track.colors && (
            <button
              onClick={() => {
                const r = shufflePalette();
                if (r) toast.success("Palette shuffled");
              }}
              className="inline-flex items-center justify-center gap-2 rounded-full glass px-4 h-9 text-xs hover:bg-foreground/10 transition-colors text-muted-foreground hover:text-foreground"
              title="Reroll palette colors"
              aria-label="Shuffle palette colors"
            >
              <Shuffle className="h-3.5 w-3.5" /> Shuffle
            </button>
          )}
          {flags.enableEditPalette && saved && track.colors && (
            <button
              onClick={() => setPaletteOpen(true)}
              className="inline-flex items-center justify-center gap-2 rounded-full glass px-4 h-9 text-xs hover:bg-foreground/10 transition-colors text-muted-foreground hover:text-foreground"
            >
              <Palette className="h-3.5 w-3.5" /> Edit Palette
            </button>
          )}
        </div>
        )}

        {dialogs}

        <p className="mt-4 text-[10px] uppercase tracking-[0.28em] text-muted-foreground/80">
          {isUpload
            ? "Aurascope reacting to audio"
            : "Aura generated from track identity"}
        </p>

        {track.streaming && (
          <div className="mt-6 w-full animate-fade-up">
            <StreamingChips links={track.streaming} />
          </div>
        )}

        <div className="mt-10 w-full max-w-md animate-fade-up">
          <AuraProfileCard
            name={track.auraName}
            moods={track.moods}
            energy={track.energy}
            description={track.description}
            palette={track.palette}
            musicalKey={track.musicalKey}
            tempoBand={track.tempoBand}
            density={track.density}
            paletteName={track.paletteName}
            vibeDescription={track.vibeDescription}
            motionKeywords={track.motionKeywords}
            colors={track.colors}
            keyDetected={track.keyDetected}
            pitchCenter={track.pitchCenter}
            sourceType={track.sourceType}
            colorGuided={track.colorGuided}
            insight={insight}
            onSaveStory={
              isOwner
                ? async (text) => {
                    const next: AuraInsight = insight
                      ? { ...insight, story: text }
                      : {
                          auraName: track.auraName,
                          story: text,
                          emotionalDNA: [],
                          personalityTraits: [],
                          visualMeaning: "",
                        };
                    setInsight(next);
                    const { error } = await supabase
                      .from("auras")
                      .update({ insight: next as never })
                      .eq("id", track.id);
                    if (error) toast.error("Couldn't save your story — try again.");
                    else toast.success("Aura Story saved");
                  }
                : undefined
            }
            editable={saved}
            onSaveVibe={async (text) => {
              updateTrack(track.id, { vibeDescription: text });
              setTrack({ ...track, vibeDescription: text });
              try {
                await updateAuraVibe(track.id, text);
                toast.success("Vibe updated");
              } catch {
                toast.success("Vibe saved locally");
              }
            }}
            onRegenerateVibe={async () => {
              const gen = generateAura({
                id: track.id + "-" + Date.now(),
                title: track.title,
                artist: track.artist,
                moods: track.moods,
                detectedKey: track.detectedKey ?? null,
                pitchCenter: track.pitchCenter ?? null,
                energyOverride: track.energy,
                sourceType: track.sourceType,
                userColorInfluence: track.userColorInfluence,
                vibeSeed: track.influenceSettings?.vibeNote ?? null,
              });
              const text = gen.vibeDescription;
              updateTrack(track.id, { vibeDescription: text });
              setTrack({ ...track, vibeDescription: text });
              try {
                await updateAuraVibe(track.id, text);
                toast.success("New vibe generated");
              } catch {
                toast.success("New vibe (saved locally)");
              }
            }}
          />
        </div>

        {isOwner && auraStatus && ownerUserId === profile?.id && (
          <div className="mt-8 w-full max-w-md">
            <AuraStatusControl auraId={track.id} status={auraStatus} onChange={setAuraStatus} />
          </div>
        )}

        {ownerUserId && auraStatus !== "draft" && (
          <AuraSocialBar auraId={track.id} ownerId={ownerUserId} />
        )}

        <p className="mt-10 text-[11px] uppercase tracking-[0.32em] text-muted-foreground">
          A living link for this track
        </p>
      </main>

      <div className="pb-6 grid place-items-center opacity-50">
        <Logo size={20} />
      </div>
    </div>
  );
}
