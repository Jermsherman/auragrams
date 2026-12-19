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
import { KEY_MIN_CONFIDENCE } from "@/lib/audioSignature";
import type { AuraStatus } from "@/lib/auraStatus";
import type { SongReading } from "@/lib/songContour";
import type { Track } from "@/lib/tracks";
import { cn } from "@/lib/utils";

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
  statusControl,
  social,
  dialogs,
}: Props) {
  const deckRef = useRef<AudioDeckHandle>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const metricsRef = useRef<React.MutableRefObject<AudioMetrics> | null>(null);
  const [, force] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [duration, setDuration] = useState(0);
  const [moreOpen, setMoreOpen] = useState(false);

  const p = getPersonality(track.palette);
  const identity = track.audioIdentity ?? reading?.identity ?? null;
  const glow = track.colors?.glow ?? p.glow;
  const accent = track.colors?.accent ?? p.stops[2];

  const artist =
    track.visibilityMode !== "anonymous" && !UNNAMED_ARTISTS.has(track.artist.trim().toLowerCase())
      ? track.artist
      : "";

  // Only readings we can stand behind. New Auras carry them from upload;
  // older ones are re-read from the audio, never from stored guesses.
  const key = track.audioIdentity
    ? track.keyDetected &&
      track.musicalKey &&
      track.musicalKey !== "Unknown" &&
      (track.keyConfidence ?? 0) >= KEY_MIN_CONFIDENCE
      ? track.musicalKey
      : null
    : reading?.key && reading.key.confidence >= KEY_MIN_CONFIDENCE
      ? reading.key.key
      : null;
  const length = duration || identity?.durationSec || track.audioDurationSeconds || 0;
  const lift = identity?.liftAtSec ?? null;
  const hasDetails = length > 0 || identity?.bpm != null || !!key || lift != null;
  const isCreator = isOwner || isGuestCreator;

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
            <p className="mt-3 flex items-baseline justify-center gap-3 lg:mt-5 lg:justify-start">
              <span className="text-[11px] uppercase tracking-[0.28em] text-muted-foreground">Aura</span>
              <span className="aura-name min-w-0 truncate font-display text-xl sm:text-2xl">
                {track.auraName}
              </span>
            </p>
          </div>

          <div
            className={cn(
              "grid place-items-center py-3 [--scope:min(70vw,36svh)] lg:col-start-1 lg:row-span-4 lg:row-start-1 lg:py-0 lg:[--scope:min(36vw,62svh,470px)]",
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
                onDuration={setDuration}
                onAnalyserReady={(a) => {
                  analyserRef.current = a;
                  force((n) => n + 1);
                }}
                onMetricsReady={(m) => {
                  metricsRef.current = m;
                  force((n) => n + 1);
                }}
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
                <Link
                  to="/create"
                  className="mt-4 inline-flex h-10 items-center rounded-full bg-aura-gradient px-5 text-xs font-medium text-primary-foreground"
                >
                  {track.sourceType === "raw_recording" ? "Record again" : "Upload again"}
                </Link>
              </div>
            )}

            {isGuestCreator ? (
              <div className="mt-6">
                <Link
                  to="/auth"
                  search={{ mode: "signup", redirect: `/aura/${track.id}?claim=1` }}
                  className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-full bg-aura-gradient px-6 text-sm font-medium text-primary-foreground press-depth sm:w-auto"
                >
                  <Bookmark className="h-4 w-4" />
                  {claiming ? "Saving…" : "Save Aura & Build AuraLink"}
                </Link>
                <p className="mt-3 text-xs leading-relaxed text-muted-foreground">
                  This Aura lives only on this device, for 72 hours. Save it to keep it and get a
                  link you can share.
                </p>
              </div>
            ) : isOwner ? (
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
          {(note || canEditNote) && (
            <SongNote note={note} editable={canEditNote} onSave={onSaveNote} />
          )}

          {hasDetails && (
            <dl className="glass grid grid-cols-2 gap-x-6 gap-y-4 rounded-2xl px-5 py-4 sm:flex sm:flex-wrap sm:items-end sm:gap-x-10">
              {length > 0 && <Detail label="Length" value={clock(length)} />}
              {identity?.bpm != null && (
                <Detail label="Tempo" value={`${Math.round(identity.bpm)} BPM`} hint="estimated" />
              )}
              {key && <Detail label="Key" value={key} hint="estimated" />}
              {lift != null && audioUrl && (
                <div>
                  <dt className="text-[11px] uppercase tracking-[0.2em] text-muted-foreground">
                    Biggest lift
                  </dt>
                  <dd className="mt-1">
                    <button
                      type="button"
                      onClick={() => deckRef.current?.seekTo(lift, true)}
                      aria-label={`Jump to the biggest lift at ${clock(lift)}`}
                      className="font-display text-lg tabular-nums text-foreground underline decoration-foreground/30 underline-offset-4 transition-colors hover:decoration-foreground"
                    >
                      {clock(lift)}
                    </button>
                  </dd>
                </div>
              )}
            </dl>
          )}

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
                  {track.audioIdentity && (
                    <p className="text-xs leading-relaxed text-muted-foreground">
                      Signature{" "}
                      <span className="tabular-nums text-foreground">{track.audioIdentity.serial}</span>,
                      read from the sound of this track. The same audio always gives the same one.
                    </p>
                  )}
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

function Detail({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div>
      <dt className="text-[11px] uppercase tracking-[0.2em] text-muted-foreground">{label}</dt>
      <dd className="mt-1 font-display text-lg tabular-nums text-foreground">
        {value}
        {hint && <span className="ml-2 font-sans text-xs text-muted-foreground">{hint}</span>}
      </dd>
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
