// The result page for an uploaded track, composed like a record player:
// the song, its Aura, one large orb, and a transport that is always in reach.

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import {
  Bookmark,
  Check,
  ChevronDown,
  Layers,
  Palette,
  Pencil,
  Play,
  Share2,
  Shuffle,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { Logo } from "@/components/Logo";
import { AuraAtmosphere } from "@/components/AuraAtmosphere";
import { Aurascope, aurascopeAuraFromTrack } from "@/components/Aurascope";
import { AudioUploadPlayer, type AudioDeckHandle } from "@/components/AudioUploadPlayer";
import { AuraStatusBadge } from "@/components/AuraStatusControl";
import { BandDriveInfo } from "@/components/BandDriveInfo";
import { StreamingChips } from "@/components/StreamingLinks";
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
import { getPersonality } from "@/lib/aura";
import type { AudioMetrics } from "@/lib/audioBands";
import type { AuraStatus } from "@/lib/auraStatus";
import type { SongReading } from "@/lib/songContour";
import { songMoments } from "@/lib/songMoments";
import type { Track } from "@/lib/tracks";
import { cn } from "@/lib/utils";
import { persistReturnPath } from "@/lib/authReturnPath";
import { lookNameFor, usesPlanetRenderer, vividPlanetPalette } from "@/lib/visualStyle";
import { persistClaimIntent } from "@/lib/guestClaim";
import {
  approvedPublicWords,
  editableStyling,
  recordingMeasurements,
} from "@/lib/songResultLayers";
import { clampSongTimestamp, formatSongClock } from "@/lib/songTimestamp";

const NOTE_MAX = 280;
const UNNAMED_ARTISTS = new Set(["", "unknown", "anonymous artist"]);

function clock(seconds: number) {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${s.toString().padStart(2, "0")}`;
}

type Props = {
  track: Track;
  audioUrl: string | null;
  audioLoading: boolean;
  /** Tempo, key and contour read from the audio for Auras saved before identities. */
  reading: SongReading | null;
  reveal: boolean;
  isOwner: boolean;
  /** A signed-out visitor looking at the Aura they just made on this device. */
  isGuestCreator: boolean;
  claiming: boolean;
  claimFailed?: boolean;
  onRetryClaim?: () => void;
  saved: boolean;
  /** Present once the Aura exists in the creator's account. */
  auraStatus: AuraStatus | null;
  note: string;
  canEditNote: boolean;
  onSaveNote: (text: string) => Promise<void> | void;
  onSave: () => void;
  onShare: () => void;
  onShareCard: () => void;
  onShuffle?: () => void;
  onEditPalette?: () => void;
  onAddToAuracle?: () => void;
  onStory?: () => void;
  onDelete: () => void;
  onPlaybackError?: () => void;
  onEditStyling?: () => void;
  /** Cue playback to this second once audio metadata is ready. */
  startAtSec?: number | null;
  onPlaybackTime?: (seconds: number, duration: number) => void;
  statusControl?: ReactNode;
  social?: ReactNode;
  dialogs?: ReactNode;
};

export function UploadedAuraView({
  track,
  audioUrl,
  audioLoading,
  reading,
  reveal,
  isOwner,
  isGuestCreator,
  claiming,
  claimFailed = false,
  onRetryClaim,
  saved,
  auraStatus,
  note,
  canEditNote,
  onSaveNote,
  onSave,
  onShare,
  onShareCard,
  onShuffle,
  onEditPalette,
  onAddToAuracle,
  onStory,
  onDelete,
  onPlaybackError,
  onEditStyling,
  startAtSec = null,
  onPlaybackTime,
  statusControl,
  social,
  dialogs,
}: Props) {
  const deckRef = useRef<AudioDeckHandle>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const metricsRef = useRef<React.MutableRefObject<AudioMetrics> | null>(null);
  const [, force] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [durationSec, setDurationSec] = useState(0);
  const [cuedAt, setCuedAt] = useState<number | null>(null);
  const cuedRef = useRef(false);

  const p = getPersonality(track.palette);
  const identity = track.audioIdentity ?? reading?.identity ?? null;
  const glow = track.colors?.glow ?? p.glow;
  const accent = track.colors?.accent ?? p.stops[2];

  const artist =
    track.visibilityMode !== "anonymous" && !UNNAMED_ARTISTS.has(track.artist.trim().toLowerCase())
      ? track.artist
      : "";

  const moments = audioUrl ? songMoments(identity) : [];
  const measurements = recordingMeasurements(track, reading);
  const styling = editableStyling(track);
  const publicWords = approvedPublicWords(track, note);
  const facts = [
    measurements.tempoBpm != null ? `${measurements.tempoBpm} BPM` : null,
    measurements.musicalKey,
    measurements.durationLabel,
    measurements.frequencyBalance,
  ].filter((x): x is string => !!x);
  // The serial only ever comes from this track's own saved audio identity.
  const serial = track.audioIdentity?.serial ?? null;
  const planetSwatches = usesPlanetRenderer(track.visualStyle, track.coreShape)
    ? (track.visualStyle?.colors ?? vividPlanetPalette(track.colors, track.visualStyle?.seed ?? track.seed))
    : null;
  const swatches = Array.from(
    new Set(
      (planetSwatches
        ? planetSwatches
        : track.colors?.swatches?.length
        ? track.colors.swatches
        : track.colors
          ? [track.colors.primary, track.colors.secondary, track.colors.accent]
          : p.stops
      ).filter(Boolean),
    ),
  ).slice(0, 4);
  const isCreator = isOwner || isGuestCreator;

  useEffect(() => {
    cuedRef.current = false;
    setCuedAt(null);
  }, [track.id, startAtSec, audioUrl]);

  useEffect(() => {
    if (cuedRef.current) return;
    if (startAtSec == null || !audioUrl) return;
    let cancelled = false;
    const apply = () => {
      if (cancelled || cuedRef.current || !deckRef.current) return false;
      const duration = deckRef.current.getDuration();
      if (!(duration > 0)) return false;
      const cue = clampSongTimestamp(startAtSec, duration);
      deckRef.current.seekTo(cue, false);
      const reached = deckRef.current.getCurrentTime();
      if (Math.abs(reached - cue) > 1) return false;
      cuedRef.current = true;
      setCuedAt(cue);
      return true;
    };
    if (apply()) return;
    const timer = window.setInterval(() => {
      if (apply()) window.clearInterval(timer);
    }, 50);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [startAtSec, audioUrl, durationSec, track.id]);

  return (
    <div
      className="relative flex min-h-screen flex-col overflow-hidden"
      style={{ ["--aura-glow" as string]: glow, ["--aura-accent" as string]: accent }}
    >
      <AuraAtmosphere personality={p} />

      <header className="relative z-10 flex items-center justify-between gap-3 px-5 pt-4 sm:px-8 sm:pt-6">
        <Link to="/" className="transition-opacity hover:opacity-80" aria-label="Auragram home">
          <Logo />
        </Link>
        {isOwner && auraStatus && <AuraStatusBadge status={auraStatus} />}
      </header>

      <main className="relative z-10 mx-auto w-full max-w-6xl flex-1 px-5 sm:px-8">
        <section className="grid items-center gap-x-16 gap-y-5 pb-10 pt-5 lg:min-h-[calc(100svh-4.5rem)] lg:grid-cols-2 lg:grid-rows-[1fr_auto_auto_1fr] lg:pb-6 lg:pt-0">
          <div className="min-w-0 text-center lg:col-start-2 lg:row-start-2 lg:text-left">
            <h1 className="font-display text-3xl leading-tight text-foreground text-balance line-clamp-2 sm:text-4xl lg:text-5xl">
              {track.title}
            </h1>
            {artist && <p className="mt-1.5 truncate text-base text-muted-foreground">{artist}</p>}
            <div className="mt-3 flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5 lg:mt-5 lg:justify-start">
              <p className="flex min-w-0 max-w-full items-baseline gap-3">
                <span className="text-[11px] uppercase tracking-[0.28em] text-muted-foreground">Aura</span>
                <span className="aura-name min-w-0 truncate font-display text-xl sm:text-2xl">
                  {track.auraName}
                </span>
              </p>
              <p className="text-xs uppercase tracking-[0.18em] text-muted-foreground" data-testid="result-core">
                {lookNameFor(track.visualStyle, track.coreShape)}
              </p>
              <p className="flex shrink-0 items-center gap-2.5" data-testid="aura-signature">
                <span className="flex items-center gap-1" aria-hidden>
                  {swatches.map((c) => (
                    <span
                      key={c}
                      className="h-2.5 w-2.5 rounded-full ring-1 ring-foreground/20"
                      style={{ background: c }}
                    />
                  ))}
                </span>
                {serial && <span className="sr-only">Signature {serial}</span>}
              </p>
            </div>
          </div>

          <div
            className={cn(
              "grid place-items-center overflow-visible py-3 [--scope:min(74vw,42svh)] lg:col-start-1 lg:row-span-4 lg:row-start-1 lg:py-0 lg:[--scope:min(38vw,62svh,520px)]",
              reveal ? "animate-orb-ignite" : "animate-fade-up",
            )}
          >
            <Aurascope
              aura={aurascopeAuraFromTrack(track)}
              size="large"
              mode="full"
              dimension="var(--scope)"
              spinnable
              isPlaying={playing}
              audioAnalysisData={{
                analyser: analyserRef,
                metricsRef: metricsRef.current ?? undefined,
              }}
              showLabel={false}
            />
          </div>

          <div className="min-w-0 lg:col-start-2 lg:row-start-3 lg:pt-4">
            {audioUrl ? (
              <AudioUploadPlayer
                ref={deckRef}
                src={audioUrl}
                auraId={track.id}
                levels={identity?.levels ?? null}
                accent={accent}
                glow={glow}
                onPlayingChange={setPlaying}
                onAnalyserReady={(a) => {
                  analyserRef.current = a;
                  force((n) => n + 1);
                }}
                onMetricsReady={(m) => {
                  metricsRef.current = m;
                  force((n) => n + 1);
                }}
                onDuration={(seconds) => {
                  setDurationSec(seconds);
                  onPlaybackTime?.(deckRef.current?.getCurrentTime() ?? 0, seconds);
                }}
                onTimeUpdate={(seconds) => {
                  onPlaybackTime?.(seconds, durationSec || deckRef.current?.getDuration() || 0);
                }}
                onPlaybackError={onPlaybackError}
              />
            ) : audioLoading ? (
              <p className="glass rounded-2xl px-5 py-5 text-center text-sm text-muted-foreground">
                Preparing playback…
              </p>
            ) : (
              <div className="glass rounded-2xl px-5 py-5 text-center">
                <p className="text-sm text-foreground/90">
                  {track.sourceType === "raw_recording"
                    ? "This recording is no longer available."
                    : "This track's audio is no longer available."}
                </p>
                {(isOwner || isGuestCreator) && (
                  <Link
                    to="/create"
                    className="mt-4 inline-flex h-10 items-center rounded-full bg-aura-gradient px-5 text-xs font-medium text-primary-foreground"
                  >
                    {track.sourceType === "raw_recording" ? "Record again" : "Upload again"}
                  </Link>
                )}
              </div>
            )}

            {cuedAt != null && (
              <p className="mt-3 text-center text-xs text-muted-foreground" data-testid="timestamp-cue">
                Cued to {formatSongClock(cuedAt)}. Playback starts the full track at this moment.
              </p>
            )}

            {isGuestCreator ? (
              <div className="mt-6">
                <Link
                  to="/auth"
                  search={{ mode: "signup", redirect: `/aura/${track.id}?claim=1` }}
                  onClick={() => {
                    persistClaimIntent(track.id);
                    persistReturnPath(`/aura/${track.id}?claim=1`);
                  }}
                  className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-full bg-aura-gradient px-6 text-sm font-medium text-primary-foreground press-depth sm:w-auto"
                >
                  <Bookmark className="h-4 w-4" />
                  {claiming ? "Saving…" : "Save this Aura"}
                </Link>
                <p className="mt-3 text-xs leading-relaxed text-muted-foreground">
                  This Aura lives only on this device, for 72 hours. Save it to keep it, then
                  continue to artist page setup.
                </p>
              </div>
            ) : null}

            {claimFailed && (
              <div className="mt-4 text-center" role="alert">
                <p className="text-sm text-foreground">This Aura is still on this device. Saving to your account did not finish.</p>
                <button
                  type="button"
                  className="mt-2 inline-flex min-h-11 items-center justify-center rounded-full border border-border/70 px-4 text-sm"
                  onClick={onRetryClaim}
                >
                  Retry save
                </button>
              </div>
            )}

            {isGuestCreator ? null : isOwner ? (
              <div className="mt-6">
                <div className="flex flex-wrap gap-2">
                  {auraStatus && (
                    <button
                      type="button"
                      onClick={onShare}
                      className="inline-flex h-12 items-center justify-center gap-2 rounded-full bg-aura-gradient px-6 text-sm font-medium text-primary-foreground press-depth"
                    >
                      <Share2 className="h-4 w-4" /> Share
                    </button>
                  )}
                  {!saved && (
                    <button
                      type="button"
                      onClick={onSave}
                      className={cn(
                        "inline-flex h-12 items-center justify-center gap-2 rounded-full px-6 text-sm font-medium press-depth",
                        auraStatus ? "glass text-foreground" : "bg-aura-gradient text-primary-foreground",
                      )}
                    >
                      <Bookmark className="h-4 w-4" /> Save to My Auras
                    </button>
                  )}
                </div>
                {auraStatus === "draft" ? (
                  <p className="mt-3 text-xs leading-relaxed text-muted-foreground">
                    Private draft. Only you can open its link until you change who can see it, under
                    More.
                  </p>
                ) : !auraStatus ? (
                  <p className="mt-3 text-xs leading-relaxed text-muted-foreground">
                    This Aura is only on this device, so there is no link to share yet.
                  </p>
                ) : null}
              </div>
            ) : auraStatus && auraStatus !== "draft" ? (
              <div className="mt-6">
                <button
                  type="button"
                  onClick={onShare}
                  className="inline-flex h-12 items-center justify-center gap-2 rounded-full glass px-6 text-sm font-medium text-foreground press-depth"
                >
                  <Share2 className="h-4 w-4" /> Share
                </button>
              </div>
            ) : null}
          </div>
        </section>

        <div className="mx-auto w-full max-w-2xl space-y-8 pb-14">
          <section
            aria-label="Track details"
            className="space-y-3 rounded-2xl glass px-5 py-4"
            data-testid="recording-measurements"
          >
            <div>
              <p className="text-[11px] uppercase tracking-[0.28em] text-muted-foreground">
                Track details
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                Read-only facts from the audio. These are not styling choices.
              </p>
            </div>
            {moments.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {moments.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => deckRef.current?.seekTo(m.atSec, true)}
                    aria-label={`Play from ${clock(m.atSec)}, ${m.label.toLowerCase()}`}
                    className="inline-flex h-11 items-center gap-2.5 rounded-full glass pl-3.5 pr-4 text-foreground transition-colors hover:bg-foreground/10 press-depth"
                  >
                    <Play className="h-3.5 w-3.5 text-muted-foreground" aria-hidden />
                    <span className="font-display text-base tabular-nums">{clock(m.atSec)}</span>
                    <span className="text-xs text-muted-foreground">{m.label}</span>
                  </button>
                ))}
              </div>
            )}
            <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4" data-testid="song-facts">
              <div>
                <dt className="text-[11px] uppercase tracking-[0.18em] text-muted-foreground">Tempo</dt>
                <dd className="mt-1 tabular-nums text-foreground/90">
                  {measurements.tempoBpm != null ? `${measurements.tempoBpm} BPM` : "Not measured"}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] uppercase tracking-[0.18em] text-muted-foreground">Key / feel</dt>
                <dd className="mt-1 text-foreground/90">{measurements.musicalKey ?? "Not measured"}</dd>
              </div>
              <div>
                <dt className="text-[11px] uppercase tracking-[0.18em] text-muted-foreground">Duration</dt>
                <dd className="mt-1 tabular-nums text-foreground/90">
                  {measurements.durationLabel ?? "Not measured"}
                </dd>
              </div>
              {measurements.frequencyBalance && (
                <div>
                  <dt className="text-[11px] uppercase tracking-[0.18em] text-muted-foreground">
                    Frequency balance
                  </dt>
                  <dd className="mt-1 text-foreground/90">{measurements.frequencyBalance}</dd>
                </div>
              )}
            </dl>
            {facts.length > 0 && (
              <p className="text-xs text-muted-foreground">Tempo and key are estimated from the recording.</p>
            )}
          </section>

          <section
            aria-label="Aura style"
            className="space-y-3 rounded-2xl glass px-5 py-4"
            data-testid="editable-styling"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[11px] uppercase tracking-[0.28em] text-muted-foreground">
                  Aura style
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Your visual choices. Re-reading the song never overwrites them.
                </p>
              </div>
              {isCreator && onEditStyling && (
                <button
                  type="button"
                  onClick={onEditStyling}
                  className="inline-flex h-9 items-center gap-1.5 rounded-full glass px-3 text-xs text-foreground"
                  data-testid="edit-styling"
                >
                  <Pencil className="h-3.5 w-3.5" /> Edit styling
                </button>
              )}
            </div>
            <dl className="grid gap-3 text-sm sm:grid-cols-3">
              <div>
                <dt className="text-[11px] uppercase tracking-[0.18em] text-muted-foreground">Look</dt>
                <dd className="mt-1 text-foreground/90" data-testid="styling-core">
                  {lookNameFor(track.visualStyle, track.coreShape)}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] uppercase tracking-[0.18em] text-muted-foreground">
                  Palette / visual style
                </dt>
                <dd className="mt-1 text-foreground/90">{styling.paletteLabel}</dd>
              </div>
              <div>
                <dt className="text-[11px] uppercase tracking-[0.18em] text-muted-foreground">
                  Band assignments
                </dt>
                <dd className="mt-1 text-foreground/90">{styling.bandAssignments.join(" · ")}</dd>
              </div>
            </dl>
          </section>

          <section
            aria-label="Moods & artist note"
            className="space-y-3 rounded-2xl glass px-5 py-4"
            data-testid="approved-public-words"
          >
            <div>
              <p className="text-[11px] uppercase tracking-[0.28em] text-muted-foreground">
                Moods & artist note
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                Accepted moods and the artist note, separate from recording facts.
              </p>
            </div>
            {publicWords.moods.length > 0 ? (
              <div className="flex flex-wrap gap-2" data-testid="public-moods">
                {publicWords.moods.map((mood) => (
                  <span
                    key={mood}
                    className="inline-flex h-8 items-center rounded-full glass px-3 text-xs text-foreground"
                  >
                    {mood}
                  </span>
                ))}
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">No moods published yet.</p>
            )}
            {(note || canEditNote) && (
              <SongNote note={note} editable={canEditNote} onSave={onSaveNote} />
            )}
          </section>

          {track.streaming && <StreamingChips links={track.streaming} />}

          {isCreator && (
            <section>
              <button
                type="button"
                onClick={() => setMoreOpen((o) => !o)}
                aria-expanded={moreOpen}
                className="flex w-full items-center justify-between rounded-2xl glass px-5 py-3.5 text-sm text-foreground transition-colors hover:bg-foreground/5"
              >
                More
                <ChevronDown
                  className={cn("h-4 w-4 text-muted-foreground transition-transform", moreOpen && "rotate-180")}
                />
              </button>
              {moreOpen && (
                <div className="mt-4 space-y-5">
                  {isOwner && (
                    <div className="flex flex-wrap gap-2">
                      <Tool onClick={onShareCard} icon={<Sparkles className="h-3.5 w-3.5" />}>
                        Share as a card
                      </Tool>
                      {onShuffle && (
                        <Tool onClick={onShuffle} icon={<Shuffle className="h-3.5 w-3.5" />}>
                          Shuffle colors
                        </Tool>
                      )}
                      {onEditPalette && (
                        <Tool onClick={onEditPalette} icon={<Palette className="h-3.5 w-3.5" />}>
                          Edit palette
                        </Tool>
                      )}
                      {onAddToAuracle && (
                        <Tool onClick={onAddToAuracle} icon={<Layers className="h-3.5 w-3.5" />}>
                          Add to Auracle
                        </Tool>
                      )}
                      {onStory && (
                        <Tool onClick={onStory} icon={<Sparkles className="h-3.5 w-3.5" />}>
                          Story preview
                        </Tool>
                      )}
                    </div>
                  )}
                  {statusControl}
                  <BandDriveInfo bands={track.bands} hasVocals={track.hasVocals !== false} />
                  {isOwner && saved && (
                    <AlertDialog>
                      <AlertDialogTrigger asChild>
                        <button
                          type="button"
                          className="inline-flex h-9 items-center gap-2 rounded-full px-1 text-xs text-muted-foreground transition-colors hover:text-destructive"
                        >
                          <Trash2 className="h-3.5 w-3.5" /> Delete this Aura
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
                          <AlertDialogAction onClick={onDelete}>Delete</AlertDialogAction>
                        </AlertDialogFooter>
                      </AlertDialogContent>
                    </AlertDialog>
                  )}
                </div>
              )}
            </section>
          )}

          {social}
        </div>
        {dialogs}
      </main>

      <div className="relative z-10 grid place-items-center pb-6 opacity-50">
        <Logo size={20} />
      </div>
    </div>
  );
}

function Tool({
  onClick,
  icon,
  children,
}: {
  onClick: () => void;
  icon: ReactNode;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex h-10 items-center gap-2 rounded-full glass px-4 text-xs text-foreground transition-colors hover:bg-foreground/10"
    >
      {icon}
      {children}
    </button>
  );
}

/** The creator's own words about the song. Nothing here is generated. */
function SongNote({
  note,
  editable,
  onSave,
}: {
  note: string;
  editable: boolean;
  onSave: (text: string) => Promise<void> | void;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(note);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!editing) setDraft(note);
  }, [note, editing]);

  if (editing) {
    return (
      <div>
        <label htmlFor="song-note" className="sr-only">
          Your note about this song
        </label>
        <textarea
          id="song-note"
          autoFocus
          value={draft}
          onChange={(e) => setDraft(e.target.value.slice(0, NOTE_MAX))}
          rows={3}
          maxLength={NOTE_MAX}
          placeholder="What should someone know about this song?"
          className="w-full resize-none rounded-2xl glass px-4 py-3 text-base leading-relaxed text-foreground outline-hidden placeholder:text-muted-foreground focus:border-foreground/30"
        />
        <div className="mt-2 flex items-center justify-between gap-2">
          <span className="text-xs tabular-nums text-muted-foreground">
            {draft.length}/{NOTE_MAX}
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={saving}
              onClick={() => {
                setEditing(false);
                setDraft(note);
              }}
              className="inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-xs text-muted-foreground hover:text-foreground"
            >
              <X className="h-3.5 w-3.5" /> Cancel
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={async () => {
                setSaving(true);
                try {
                  await onSave(draft.trim());
                  setEditing(false);
                } finally {
                  setSaving(false);
                }
              }}
              className="inline-flex h-9 items-center gap-1.5 rounded-full bg-aura-gradient px-4 text-xs font-medium text-primary-foreground disabled:opacity-60"
            >
              <Check className="h-3.5 w-3.5" /> Save note
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!note) {
    return (
      <button
        type="button"
        onClick={() => setEditing(true)}
        className="inline-flex h-10 items-center gap-2 rounded-full glass px-4 text-sm text-muted-foreground transition-colors hover:text-foreground"
      >
        <Pencil className="h-3.5 w-3.5" /> Add a note about this song
      </button>
    );
  }

  return (
    <div>
      <p className="whitespace-pre-line font-display text-lg leading-relaxed text-foreground text-pretty sm:text-xl">
        {note}
      </p>
      {editable && (
        <button
          type="button"
          onClick={() => setEditing(true)}
          className="mt-3 inline-flex h-8 items-center gap-1.5 rounded-full text-xs text-muted-foreground transition-colors hover:text-foreground"
        >
          <Pencil className="h-3.5 w-3.5" /> Edit note
        </button>
      )}
    </div>
  );
}
