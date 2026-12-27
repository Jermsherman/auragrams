// Song-page share hub: Copy song link, Share artist page, Share from a timestamp, Save artwork.
// Drafts never expose a fan song URL. Timestamp links start the full track.

import { useMemo, useRef, useState, type ReactNode } from "react";
import { Download, Copy, Share2, Instagram, Twitter, Link2, Clock, Image as ImageIcon } from "lucide-react";
import { toPng } from "html-to-image";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { AuraShareCard, type ShareVariant } from "./AuraShareCard";
import type { Track } from "@/lib/tracks";
import type { AuraInsight } from "@/lib/auraInsight";
import { computeAuraTraits } from "@/lib/auraTraits";
import type { AuraStatus } from "@/lib/auraStatus";
import { canExposeFanSongUrl, fanSongShareUrl } from "@/lib/auraShare";
import {
  artistPagePath,
  cleanSongShareUrl,
  excerptDistinctionCopy,
  timestampLinkExplanation,
  timestampSongShareUrl,
} from "@/lib/songShare";
import { formatSongClock, songTimestampShareSeconds } from "@/lib/songTimestamp";
import { waitForArtworkReady } from "@/lib/artworkReady";

type ShareAction = "song" | "artist" | "moment" | "artwork";

type Props = {
  track: Track;
  insight?: AuraInsight | null;
  shareUrl?: string | null;
  auraStatus?: AuraStatus | null;
  artistPageSlug?: string | null;
  isOwner?: boolean;
  currentTimeSec?: number;
  durationSec?: number;
  onChooseAudience?: () => void;
  open: boolean;
  onOpenChange: (b: boolean) => void;
};

export function AuraShareDialog({
  track,
  insight,
  shareUrl,
  auraStatus,
  artistPageSlug = null,
  isOwner = false,
  currentTimeSec = 0,
  durationSec = 0,
  onChooseAudience,
  open,
  onOpenChange,
}: Props) {
  const [action, setAction] = useState<ShareAction>("song");
  const [variant, setVariant] = useState<ShareVariant>("story");
  const [busy, setBusy] = useState<null | "download" | "copy" | "share">(null);
  const [momentSec, setMomentSec] = useState(() => songTimestampShareSeconds(currentTimeSec));
  const ref = useRef<HTMLDivElement>(null);

  const traits = useMemo(() => {
    if (insight?.personalityTraits?.length) {
      return insight.personalityTraits.slice(0, 3).map((t) => t.trait);
    }
    return computeAuraTraits(track).traits.slice(0, 3).map((t) => t.value);
  }, [insight, track]);

  const auraName = insight?.auraName || track.auraName;
  const story = insight?.story ?? null;
  const canShareSong = canExposeFanSongUrl({ status: auraStatus });
  const confirmedShareUrl =
    cleanSongShareUrl({ auraId: track.id, status: auraStatus }) ??
    (fanSongShareUrl(shareUrl ?? "", { status: auraStatus }) ? shareUrl : null);
  const artistUrl = artistPageSlug
    ? `${typeof window !== "undefined" ? window.location.origin : ""}${artistPagePath(artistPageSlug)}`
    : null;
  const showArtistShare = Boolean(artistUrl) || isOwner;
  const momentLabel = `Share from ${formatSongClock(momentSec)}`;
  const momentUrl = timestampSongShareUrl({
    auraId: track.id,
    seconds: momentSec,
    status: auraStatus,
  });

  const capture = async (): Promise<Blob | null> => {
    if (!ref.current) return null;
    const ready = await waitForArtworkReady(ref.current);
    if (!ready) throw new Error("artwork visual missing");
    const dataUrl = await toPng(ref.current, {
      cacheBust: true,
      pixelRatio: 1,
      backgroundColor: "#0a0710",
    });
    const res = await fetch(dataUrl);
    return await res.blob();
  };

  const filename = () => `auragram-${track.artistHandle}-${variant}.png`;

  const download = async () => {
    setBusy("download");
    try {
      let blob = await capture();
      if (!blob) {
        await new Promise((resolve) => setTimeout(resolve, 250));
        blob = await capture();
      }
      if (!blob) throw new Error("capture failed");
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename();
      a.click();
      URL.revokeObjectURL(url);
      toast.success("Aura card saved");
    } catch (e) {
      console.error(e);
      toast.error("Couldn't export the artwork. The planet or orb was not ready — try again.");
    } finally {
      setBusy(null);
    }
  };

  const copyArtwork = async () => {
    setBusy("copy");
    try {
      const blob = await capture();
      if (!blob) throw new Error("capture failed");
      const CI = (window as unknown as { ClipboardItem?: typeof ClipboardItem }).ClipboardItem;
      if (!CI || !navigator.clipboard?.write) {
        await download();
        return;
      }
      await navigator.clipboard.write([new CI({ "image/png": blob })]);
      toast.success("Copied to clipboard");
    } catch (e) {
      console.error(e);
      toast.error("Copy not supported here — downloading instead");
      await download();
    } finally {
      setBusy(null);
    }
  };

  const nativeShareArtwork = async () => {
    setBusy("share");
    try {
      const blob = await capture();
      if (!blob) throw new Error("capture failed");
      const file = new File([blob], filename(), { type: "image/png" });
      const nav = navigator as Navigator & {
        canShare?: (d: ShareData & { files?: File[] }) => boolean;
        share?: (d: ShareData & { files?: File[] }) => Promise<void>;
      };
      if (nav.share && nav.canShare?.({ files: [file] })) {
        await nav.share({
          files: [file],
          title: `My song's Aura: ${auraName}`,
          text: `${auraName} — ${track.title} · ${track.artist}`,
        });
      } else {
        await download();
      }
    } catch (e) {
      if ((e as Error)?.name !== "AbortError") {
        console.error(e);
        toast.error("Share unavailable — downloaded instead");
        await download();
      }
    } finally {
      setBusy(null);
    }
  };

  const copyText = async (value: string, ok: string) => {
    try {
      await navigator.clipboard.writeText(value);
      toast.success(ok);
    } catch {
      toast.error("Could not copy");
    }
  };

  const previewScale = variant === "story" ? 0.24 : 0.26;
  const cardW = 1080;
  const cardH = variant === "story" ? 1920 : 1080;
  const selectedAction: ShareAction = !canShareSong && (action === "song" || action === "moment")
    ? "artwork"
    : action === "artist" && !showArtistShare
      ? canShareSong
        ? "song"
        : "artwork"
      : action;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="bg-card/90 backdrop-blur-2xl border-border/60 left-1/2 top-1/2 w-[calc(100vw-1.5rem)] max-w-[min(28rem,calc(100vw-1.5rem))] -translate-x-1/2 -translate-y-1/2 max-h-[calc(100dvh-1.5rem-env(safe-area-inset-top)-env(safe-area-inset-bottom))] overflow-x-hidden overflow-y-hidden flex flex-col p-5"
        data-testid="aura-share-dialog"
      >
        <DialogHeader className="shrink-0">
          <DialogTitle className="font-display text-xl">Share</DialogTitle>
          <DialogDescription className="sr-only">
            Share the song, artist page, a timestamp, or the artwork.
          </DialogDescription>
        </DialogHeader>

        {!canShareSong && onChooseAudience && (
          <button
            type="button"
            data-testid="choose-audience"
            onClick={onChooseAudience}
            className="mt-1 w-full inline-flex items-center justify-center rounded-2xl bg-aura-gradient h-11 text-sm font-medium text-primary-foreground"
          >
            Choose audience
          </button>
        )}

        <div
          className="mt-1 grid grid-cols-1 gap-2 overflow-y-auto min-h-0 min-[360px]:grid-cols-2"
          data-testid="share-actions"
        >
          {canShareSong && (
            <ActionButton
              testId="share-action-song"
              active={selectedAction === "song"}
              icon={<Share2 className="h-4 w-4" />}
              label="Copy song link"
              hint="Copy the song link"
              onClick={() => setAction("song")}
            />
          )}
          {showArtistShare && (
            <ActionButton
              testId="share-action-artist"
              active={selectedAction === "artist"}
              icon={<Link2 className="h-4 w-4" />}
              label={artistUrl ? "Share artist page" : "Create artist page"}
              hint={artistUrl ? "Share the artist page" : "Publish an artist page"}
              onClick={() => setAction("artist")}
            />
          )}
          {canShareSong && (
            <ActionButton
              testId="share-action-moment"
              active={selectedAction === "moment"}
              icon={<Clock className="h-4 w-4" />}
              label={momentLabel}
              hint="Timestamp link"
              onClick={() => setAction("moment")}
            />
          )}
          <ActionButton
            testId="share-action-artwork"
            active={selectedAction === "artwork"}
            icon={<ImageIcon className="h-4 w-4" />}
            label="Save artwork"
            hint="Save an image of this song"
            onClick={() => setAction("artwork")}
          />
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto pt-3" data-testid="share-dialog-body">
          {selectedAction === "song" && canShareSong && confirmedShareUrl && (
            <div className="space-y-3" data-testid="share-song-panel">
              <p className="text-sm text-muted-foreground">
                Share the song page. This is the full track link, not the artist page.
              </p>
              <p className="text-sm text-foreground" data-testid="listener-link-note">
                Anyone with this link can hear the full song.
              </p>
              <div
                className="flex items-center gap-2 rounded-2xl border border-border/70 bg-background/40 p-2 pl-3 min-w-0"
                data-testid="fan-share-url"
              >
                <span className="flex-1 min-w-0 truncate text-xs text-muted-foreground">
                  {confirmedShareUrl}
                </span>
                <button
                  type="button"
                  onClick={() => copyText(confirmedShareUrl, "Song link copied.")}
                  className="shrink-0 inline-flex items-center gap-1.5 rounded-full bg-aura-gradient px-3 h-9 text-xs font-medium text-primary-foreground"
                >
                  <Copy className="h-3.5 w-3.5" /> Copy song link
                </button>
              </div>
            </div>
          )}

          {selectedAction === "artist" && (
            <div className="space-y-3" data-testid="share-artist-panel">
              <p className="text-sm text-muted-foreground">
                The artist page is a different link from the song page.
              </p>
              {artistUrl ? (
                <div className="space-y-2">
                  <div
                    className="flex items-center gap-2 rounded-2xl border border-border/70 bg-background/40 p-2 pl-3 min-w-0"
                    data-testid="artist-page-url"
                  >
                    <span className="flex-1 min-w-0 truncate text-xs text-muted-foreground">{artistUrl}</span>
                    <button
                      type="button"
                      onClick={() => copyText(artistUrl, "Artist page copied.")}
                      className="shrink-0 inline-flex items-center gap-1.5 rounded-full bg-aura-gradient px-3 h-9 text-xs font-medium text-primary-foreground"
                    >
                      <Copy className="h-3.5 w-3.5" /> Copy artist page
                    </button>
                  </div>
                  <a
                    href={artistUrl}
                    className="inline-flex h-10 items-center rounded-full glass px-4 text-xs text-foreground"
                  >
                    Open artist page
                  </a>
                </div>
              ) : isOwner ? (
                <div className="space-y-2" data-testid="artist-page-missing">
                  <p className="text-sm text-muted-foreground">
                    No public artist page is published yet.
                  </p>
                  <a
                    href="/auralink/create"
                    className="inline-flex h-10 items-center rounded-full bg-aura-gradient px-4 text-xs font-medium text-primary-foreground"
                    data-testid="create-artist-page"
                  >
                    Create artist page
                  </a>
                </div>
              ) : (
                <p className="text-sm text-muted-foreground" data-testid="artist-page-missing">
                  No public artist page is published for this song yet.
                </p>
              )}
            </div>
          )}

          {selectedAction === "moment" && canShareSong && (
            <div className="space-y-3" data-testid="share-moment-panel">
              <p className="text-sm text-foreground" data-testid="timestamp-vs-excerpt">
                {excerptDistinctionCopy()}
              </p>
              <p className="text-xs text-muted-foreground" data-testid="timestamp-explanation">
                {timestampLinkExplanation(momentSec)}
              </p>
              <p className="text-sm text-foreground" data-testid="listener-link-note-moment">
                Anyone with this link can hear the full song.
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  data-testid="use-current-time"
                  onClick={() => setMomentSec(songTimestampShareSeconds(currentTimeSec))}
                  className="inline-flex h-10 items-center rounded-full glass px-4 text-xs text-foreground"
                >
                  Use current time ({formatSongClock(currentTimeSec)})
                </button>
                <label className="inline-flex items-center gap-2 text-xs text-muted-foreground">
                  Seconds
                  <input
                    type="number"
                    min={0}
                    max={durationSec || undefined}
                    value={momentSec}
                    onChange={(e) => {
                      const next = Number(e.target.value);
                      if (!Number.isFinite(next) || next < 0) return;
                      const capped = durationSec > 0 ? Math.min(next, durationSec) : next;
                      setMomentSec(songTimestampShareSeconds(capped));
                    }}
                    className="h-10 w-20 rounded-xl border border-border/60 bg-background/40 px-2 text-sm text-foreground"
                    data-testid="moment-seconds"
                  />
                </label>
              </div>
              {momentUrl && (
                <div className="space-y-2">
                  <div
                    className="rounded-2xl border border-border/70 bg-background/40 px-3 py-2 text-xs text-muted-foreground break-all"
                    data-testid="moment-share-url"
                  >
                    {momentUrl}
                  </div>
                  <p className="text-xs text-muted-foreground" data-testid="moment-preview">
                    Preview: opening this link starts the full track at {formatSongClock(momentSec)}.
                  </p>
                  <button
                    type="button"
                    onClick={() => copyText(momentUrl, "Timestamp link copied.")}
                    className="inline-flex h-10 items-center gap-1.5 rounded-full bg-aura-gradient px-4 text-xs font-medium text-primary-foreground"
                  >
                    <Copy className="h-3.5 w-3.5" /> {momentLabel}
                  </button>
                </div>
              )}
            </div>
          )}

          {selectedAction === "artwork" && (
            <div className="space-y-3" data-testid="share-artwork-panel">
              <div className="grid grid-cols-2 gap-1.5 rounded-full glass p-1 text-xs">
                <button
                  onClick={() => setVariant("story")}
                  className={`inline-flex items-center justify-center gap-1.5 rounded-full h-8 transition-colors ${
                    variant === "story"
                      ? "bg-aura-gradient text-primary-foreground"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <Instagram className="h-3.5 w-3.5" /> Story 9:16
                </button>
                <button
                  onClick={() => setVariant("square")}
                  className={`inline-flex items-center justify-center gap-1.5 rounded-full h-8 transition-colors ${
                    variant === "square"
                      ? "bg-aura-gradient text-primary-foreground"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <Twitter className="h-3.5 w-3.5" /> Square 1:1
                </button>
              </div>

              <div
                className="mx-auto rounded-2xl overflow-hidden ring-1 ring-foreground/10"
                style={{
                  width: cardW * previewScale,
                  height: cardH * previewScale,
                }}
              >
                <div
                  style={{
                    width: cardW,
                    height: cardH,
                    transform: `scale(${previewScale})`,
                    transformOrigin: "top left",
                  }}
                >
                  <AuraShareCard
                    ref={ref}
                    variant={variant}
                    auraName={auraName}
                    trackTitle={track.title}
                    artist={track.artist}
                    palette={track.palette}
                    colors={track.colors}
                    traits={traits}
                    story={story}
                    insight={insight}
                    shareUrl={confirmedShareUrl ?? null}
                    auraStatus={auraStatus ?? null}
                    coreShape={track.coreShape}
                    visualStyle={track.visualStyle}
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <button
                  onClick={download}
                  disabled={busy !== null}
                  className="inline-flex items-center justify-center gap-1.5 rounded-full h-11 text-xs font-medium text-primary-foreground bg-aura-gradient disabled:opacity-50"
                >
                  <Download className="h-3.5 w-3.5" />
                  {busy === "download" ? "…" : "Download"}
                </button>
                <button
                  onClick={copyArtwork}
                  disabled={busy !== null}
                  className="inline-flex items-center justify-center gap-1.5 rounded-full h-11 text-xs font-medium glass hover:bg-foreground/10 disabled:opacity-50"
                >
                  <Copy className="h-3.5 w-3.5" />
                  {busy === "copy" ? "…" : "Copy"}
                </button>
                <button
                  onClick={nativeShareArtwork}
                  disabled={busy !== null}
                  className="inline-flex items-center justify-center gap-1.5 rounded-full h-11 text-xs font-medium glass hover:bg-foreground/10 disabled:opacity-50"
                >
                  <Share2 className="h-3.5 w-3.5" />
                  {busy === "share" ? "…" : "Share"}
                </button>
              </div>
              {!confirmedShareUrl && (
                <p className="text-center text-[11px] text-muted-foreground" data-testid="artwork-only-note">
                  Artwork only — this draft has no fan song URL.
                </p>
              )}
            </div>
          )}

          {!canShareSong && (
            <div className="mt-3 space-y-2">
              <p className="text-xs text-muted-foreground" data-testid="draft-share-private">
                This song is private until its audience is confirmed. Fans cannot open a song link yet.
              </p>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

function ActionButton({
  testId,
  active,
  icon,
  label,
  hint,
  onClick,
}: {
  testId: string;
  active: boolean;
  icon: ReactNode;
  label: string;
  hint: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      data-testid={testId}
      onClick={onClick}
      className={`min-h-14 rounded-2xl px-3 py-2 text-left transition-colors ${
        active
          ? "bg-aura-gradient text-primary-foreground"
          : "border border-border/70 bg-background/50 text-foreground hover:bg-foreground/10"
      }`}
    >
      <span className="flex items-center gap-2 text-sm font-medium">
        {icon}
        {label}
      </span>
      <span className={`mt-1 block text-[11px] ${active ? "text-primary-foreground/90" : "text-foreground/70"}`}>
        {hint}
      </span>
    </button>
  );
}
