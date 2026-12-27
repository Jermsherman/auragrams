import { useState } from "react";
import { Link } from "@tanstack/react-router";
import {
  Share2,
  Copy,
  Check,
  Sparkles,
  Music2,
  ChevronDown,
  Bookmark,
  BookmarkCheck,
  ExternalLink,
  Link2,
  Lock,
  Globe,
} from "lucide-react";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  DialogDescription,
} from "@/components/ui/dialog";
import { StoryPreviewDialog } from "./StoryPreviewDialog";
import { updateTrack, providerLabel, type Track, type StreamingLinks } from "@/lib/tracks";
import { AddToAuraLinkDialog } from "./AddToAuraLinkDialog";
import { AURA_STATUS_META, updateAuraStatus, type AuraStatus } from "@/lib/auraStatus";
import { canExposeFanSongUrl } from "@/lib/auraShare";

export function ShareDialog({
  track,
  url,
  saved = false,
  onSave,
  open: openProp,
  onOpenChange,
  hideTrigger = false,
  auraStatus = null,
  isOwner = false,
  onStatusChange,
  onArtworkExport,
}: {
  track: Track;
  url: string;
  saved?: boolean;
  onSave?: () => void;
  open?: boolean;
  onOpenChange?: (b: boolean) => void;
  hideTrigger?: boolean;
  auraStatus?: AuraStatus | null;
  isOwner?: boolean;
  onStatusChange?: (status: AuraStatus) => void;
  onArtworkExport?: () => void;
}) {
  const [openState, setOpenState] = useState(false);
  const open = openProp ?? openState;
  const setOpen = (b: boolean) => {
    setOpenState(b);
    onOpenChange?.(b);
  };
  const [storyOpen, setStoryOpen] = useState(false);
  const [addToAuraLinkOpen, setAddToAuraLinkOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [showLinks, setShowLinks] = useState(false);
  const [links, setLinks] = useState<StreamingLinks>(track.streaming ?? {});
  const [audienceOpen, setAudienceOpen] = useState(false);
  const [confirmPublic, setConfirmPublic] = useState(false);
  const [savingAudience, setSavingAudience] = useState(false);
  const [audienceError, setAudienceError] = useState<string | null>(null);
  const [pendingAudience, setPendingAudience] = useState<"unlisted" | "public" | null>(null);

  const exposeFanUrl = canExposeFanSongUrl({ status: auraStatus, isOwner });
  const isPrivate = !exposeFanUrl;

  const copy = async () => {
    if (!exposeFanUrl) {
      toast.error("This song has no fan link yet. Choose an audience first.");
      return;
    }
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      toast.success("Song link copied.");
      setTimeout(() => setCopied(false), 1800);
    } catch {
      toast.error("Could not copy");
    }
  };

  const native = async () => {
    if (!exposeFanUrl) {
      toast.error("This song has no fan link yet. Choose an audience first.");
      return;
    }
    try {
      await navigator.share({ title: `${track.title} — ${track.artist}`, url });
      setOpen(false);
    } catch {
      /* cancelled */
    }
  };

  const saveLinks = () => {
    updateTrack(track.id, { streaming: links });
    toast.success("Streaming links saved");
    setShowLinks(false);
  };

  const cancelAudience = () => {
    setAudienceOpen(false);
    setConfirmPublic(false);
    setAudienceError(null);
    setPendingAudience(null);
  };

  const saveAudience = async (next: "unlisted" | "public") => {
    setSavingAudience(true);
    setAudienceError(null);
    setPendingAudience(next);
    try {
      const saved = await updateAuraStatus(track.id, next);
      if (saved.id !== track.id || saved.status !== next) {
        throw new Error("Visibility update did not confirm the saved audience.");
      }
      onStatusChange?.(saved.status);
      setAudienceOpen(false);
      setConfirmPublic(false);
      setPendingAudience(null);
      toast.success(
        next === "public"
          ? "This Aura is now public. You can copy the song link."
          : "Link sharing is on. You can copy the song link.",
      );
    } catch {
      setAudienceError("Couldn't change who can see this Aura. The song link was not copied.");
      toast.error("Couldn't change who can see this Aura. Try again.");
    } finally {
      setSavingAudience(false);
    }
  };

  const canShare = typeof navigator !== "undefined" && "share" in navigator;

  return (
    <>
      <Dialog
        open={open}
        onOpenChange={(next) => {
          if (!next) cancelAudience();
          setOpen(next);
        }}
      >
        {!hideTrigger && (
          <DialogTrigger asChild>
            <button
              aria-label="Copy song link"
              className="inline-flex items-center gap-2 rounded-full glass px-4 h-10 text-sm hover:bg-foreground/10 transition-colors"
            >
              <Share2 className="h-4 w-4" />
              <span className="hidden sm:inline">Copy song link</span>
              <span className="sm:hidden">Share</span>
            </button>
          </DialogTrigger>
        )}
        <DialogContent
          className="bg-card/85 backdrop-blur-2xl border-border/60 max-w-[calc(100vw-1.5rem)] sm:max-w-sm max-h-[calc(100dvh-1.5rem-env(safe-area-inset-top)-env(safe-area-inset-bottom))] overflow-hidden flex flex-col"
          data-testid={isPrivate ? "draft-share-dialog" : "published-share-dialog"}
        >
          <DialogHeader className="min-w-0 shrink-0">
            <DialogTitle className="font-display text-xl sm:text-2xl truncate">
              {isPrivate ? "Share this Aura" : "Copy song link"}
            </DialogTitle>
            <DialogDescription className={isPrivate ? "" : "truncate"}>
              {isPrivate
                ? "This song is private until its audience is confirmed. Fans cannot open a song link yet."
                : track.hasLocalAudio
                  ? "Uploaded Audio"
                  : track.provider
                    ? providerLabel(track.provider)
                    : "A living link for this track."}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-2.5 pt-2 min-w-0 overflow-y-auto" data-testid="share-dialog-body">
            {exposeFanUrl ? (
              <div
                className="flex items-center gap-2 rounded-2xl border border-border/70 bg-background/40 p-2 pl-3 min-w-0"
                data-testid="fan-share-url"
              >
                <span className="flex-1 min-w-0 truncate text-xs sm:text-sm text-muted-foreground">{url}</span>
                <button
                  onClick={copy}
                  aria-label="Copy song link"
                  className="shrink-0 inline-flex items-center gap-1.5 rounded-full bg-aura-gradient px-3 h-9 text-xs font-medium text-primary-foreground"
                >
                  {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  <span className="hidden sm:inline">{copied ? "Copied" : "Copy song link"}</span>
                </button>
              </div>
            ) : (
              <div className="space-y-2.5" data-testid="draft-share-private">
                <div className="rounded-2xl border border-border/70 bg-background/40 px-3 py-3 text-sm text-muted-foreground">
                  <p className="inline-flex items-center gap-2 text-foreground">
                    <Lock className="h-4 w-4" /> {auraStatus === "draft" ? "Private draft" : "Audience not confirmed"}
                  </p>
                  <p className="mt-1.5 text-xs leading-relaxed">
                    There is no fan song URL to copy. Choose who can see this Aura, or export
                    artwork only.
                  </p>
                </div>

                {!audienceOpen ? (
                  <button
                    type="button"
                    data-testid="choose-audience"
                    onClick={() => {
                      setAudienceOpen(true);
                      setAudienceError(null);
                    }}
                    className="w-full inline-flex items-center justify-center gap-2 rounded-2xl bg-aura-gradient h-11 text-sm font-medium text-primary-foreground"
                  >
                    Choose audience
                  </button>
                ) : (
                  <div className="space-y-2 rounded-2xl border border-border/60 bg-background/30 p-3" data-testid="audience-picker">
                    <p className="text-xs text-muted-foreground">
                      The song link stays hidden until the new audience actually saves.
                    </p>
                    <button
                      type="button"
                      disabled={savingAudience}
                      onClick={() => saveAudience("unlisted")}
                      className="w-full min-h-14 rounded-xl border border-border/60 px-3 py-2 text-left hover:bg-foreground/5 disabled:opacity-60"
                    >
                      <span className="flex items-center gap-2 text-sm font-medium">
                        <Link2 className="h-4 w-4" /> {AURA_STATUS_META.unlisted.label}
                      </span>
                      <span className="mt-1 block text-xs text-muted-foreground">
                        {AURA_STATUS_META.unlisted.blurb}
                      </span>
                    </button>
                    <button
                      type="button"
                      disabled={savingAudience}
                      onClick={() => setConfirmPublic(true)}
                      className="w-full min-h-14 rounded-xl border border-border/60 px-3 py-2 text-left hover:bg-foreground/5 disabled:opacity-60"
                    >
                      <span className="flex items-center gap-2 text-sm font-medium">
                        <Globe className="h-4 w-4" /> {AURA_STATUS_META.public.label}
                      </span>
                      <span className="mt-1 block text-xs text-muted-foreground">
                        {AURA_STATUS_META.public.blurb}
                      </span>
                    </button>
                    {confirmPublic && (
                      <div className="rounded-xl border border-border/60 p-3 space-y-2">
                        <p className="text-xs text-muted-foreground">
                          Anyone will be able to find this Aura, play the audio, and share it.
                        </p>
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => setConfirmPublic(false)}
                            className="flex-1 h-9 rounded-full border border-border/60 text-xs"
                          >
                            Keep choosing
                          </button>
                          <button
                            type="button"
                            disabled={savingAudience}
                            onClick={() => saveAudience("public")}
                            className="flex-1 h-9 rounded-full bg-aura-gradient text-xs font-medium text-primary-foreground disabled:opacity-60"
                          >
                            Make public
                          </button>
                        </div>
                      </div>
                    )}
                    {audienceError && (
                      <div className="space-y-2">
                        <p className="text-xs text-destructive" data-testid="audience-save-error" role="alert">
                          {audienceError}
                        </p>
                        {pendingAudience && (
                          <button
                            type="button"
                            data-testid="retry-audience"
                            disabled={savingAudience}
                            onClick={() => saveAudience(pendingAudience)}
                            className="w-full h-10 rounded-full border border-border/60 text-xs"
                          >
                            Retry
                          </button>
                        )}
                      </div>
                    )}
                    <button
                      type="button"
                      data-testid="cancel-audience"
                      onClick={cancelAudience}
                      className="w-full h-10 rounded-full text-xs text-muted-foreground hover:text-foreground"
                    >
                      Cancel
                    </button>
                  </div>
                )}

                {onArtworkExport && (
                  <button
                    type="button"
                    data-testid="artwork-only-export"
                    onClick={() => {
                      setOpen(false);
                      onArtworkExport();
                    }}
                    className="w-full inline-flex items-center justify-center gap-2 rounded-2xl glass-strong h-11 text-sm hover:bg-foreground/[0.06] transition-colors"
                  >
                    <Sparkles className="h-4 w-4" /> Export artwork only
                  </button>
                )}
              </div>
            )}

            {/* Save to Farm */}
            {saved ? (
              <div className="w-full inline-flex items-center justify-center gap-2 rounded-2xl border border-border/60 bg-background/30 h-11 text-sm text-foreground/85">
                <BookmarkCheck className="h-4 w-4" /> Saved in My Auras
              </div>
            ) : onSave ? (
              <button
                onClick={() => {
                  onSave();
                }}
                className="w-full inline-flex items-center justify-center gap-2 rounded-2xl glass-strong h-11 text-sm hover:bg-foreground/[0.06] transition-colors"
              >
                <Bookmark className="h-4 w-4" /> Save to My Auras
              </button>
            ) : null}

            {/* Platform actions */}
            {track.streamUrl && track.provider && track.provider !== "external" && (
              <div className="grid grid-cols-2 gap-2">
                <a
                  href={track.streamUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center justify-center gap-2 rounded-2xl border border-border/60 bg-background/30 h-11 text-xs hover:bg-foreground/5 transition-colors"
                >
                  <ExternalLink className="h-3.5 w-3.5" /> Open on {providerLabel(track.provider)}
                </a>
                <button
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(track.streamUrl!);
                      toast.success("Platform link copied");
                    } catch {
                      toast.error("Could not copy");
                    }
                  }}
                  className="inline-flex items-center justify-center gap-2 rounded-2xl border border-border/60 bg-background/30 h-11 text-xs hover:bg-foreground/5 transition-colors"
                >
                  <Copy className="h-3.5 w-3.5" /> Copy Platform Link
                </button>
              </div>
            )}

            <button
              onClick={() => {
                setOpen(false);
                setStoryOpen(true);
              }}
              className="w-full inline-flex items-center justify-between gap-2 rounded-2xl glass-strong px-4 h-12 text-sm hover:bg-foreground/[0.06] transition-colors"
            >
              <span className="inline-flex items-center gap-2.5">
                <Sparkles className="h-4 w-4" /> View Story Preview
              </span>
              <span className="text-[10px] uppercase tracking-[0.24em] text-muted-foreground">
                9:16
              </span>
            </button>

            {canShare && exposeFanUrl && (
              <button
                onClick={native}
                data-testid="native-share-song"
                className="w-full inline-flex items-center justify-center gap-2 rounded-2xl border border-border/70 bg-background/40 h-11 text-sm hover:bg-foreground/5 transition-colors"
              >
                <Share2 className="h-4 w-4" /> Share song link
              </button>
            )}

            {/* Streaming links */}
            <button
              onClick={() => setShowLinks((v) => !v)}
              className="w-full inline-flex items-center justify-between rounded-2xl border border-border/60 bg-background/30 px-4 h-11 text-sm hover:bg-foreground/5 transition-colors"
            >
              <span className="inline-flex items-center gap-2.5 text-foreground/85">
                <Music2 className="h-4 w-4" /> Add streaming links
              </span>
              <ChevronDown
                className={`h-4 w-4 text-muted-foreground transition-transform ${
                  showLinks ? "rotate-180" : ""
                }`}
              />
            </button>
            {showLinks && (
              <div className="space-y-2 pt-1 animate-fade-up">
                <LinkInput
                  label="Spotify"
                  value={links.spotify ?? ""}
                  onChange={(v) => setLinks((l) => ({ ...l, spotify: v }))}
                  placeholder="https://open.spotify.com/track/…"
                />
                <LinkInput
                  label="Apple Music"
                  value={links.apple ?? ""}
                  onChange={(v) => setLinks((l) => ({ ...l, apple: v }))}
                  placeholder="https://music.apple.com/…"
                />
                <LinkInput
                  label="SoundCloud"
                  value={links.soundcloud ?? ""}
                  onChange={(v) => setLinks((l) => ({ ...l, soundcloud: v }))}
                  placeholder="https://soundcloud.com/…"
                />
                <button
                  onClick={saveLinks}
                  className="w-full rounded-full bg-aura-gradient text-primary-foreground h-10 text-sm font-medium"
                >
                  Save links
                </button>
              </div>
            )}
            <div className="grid grid-cols-2 gap-2">
              <button
                onClick={() => {
                  setOpen(false);
                  setAddToAuraLinkOpen(true);
                }}
                className="inline-flex items-center justify-center gap-2 rounded-2xl border border-border/60 bg-background/30 h-11 text-xs hover:bg-foreground/5 transition-colors"
              >
                <Link2 className="h-3.5 w-3.5" /> Add to AuraLink
              </button>
              <Link
                to="/auralink/create"
                onClick={() => setOpen(false)}
                className="inline-flex items-center justify-center gap-2 rounded-2xl border border-border/60 bg-background/30 h-11 text-xs hover:bg-foreground/5 transition-colors"
              >
                <Link2 className="h-3.5 w-3.5" /> Build artist page
              </Link>
            </div>
          </div>
        </DialogContent>
      </Dialog>
      <StoryPreviewDialog track={track} open={storyOpen} onOpenChange={setStoryOpen} />
      <AddToAuraLinkDialog
        aura={{ id: track.id, status: auraStatus ?? undefined }}
        open={addToAuraLinkOpen}
        onOpenChange={setAddToAuraLinkOpen}
      />
    </>
  );
}

function LinkInput({
  label,
  value,
  onChange,
  placeholder,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
}) {
  return (
    <label className="block">
      <span className="text-[10px] uppercase tracking-[0.24em] text-muted-foreground/80 px-1">
        {label}
      </span>
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        spellCheck={false}
        autoCapitalize="none"
        className="mt-1.5 w-full rounded-xl bg-background/40 border border-border/60 px-3 h-10 text-sm outline-none focus:border-foreground/25"
      />
    </label>
  );
}
