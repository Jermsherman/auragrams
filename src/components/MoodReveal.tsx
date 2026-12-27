import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Pause, Play } from "lucide-react";
import { Aurascope } from "@/components/Aurascope";
import { MoodPicker } from "@/components/MoodPicker";
import { generateAura } from "@/lib/aura";
import { vividPlanetAuraColors } from "@/lib/visualStyle";
import { generateAuraInputFromCreate } from "@/lib/auraInputs";
import type { AudioFeatures } from "@/lib/audioFeatures";
import type { AudioIdentity } from "@/lib/audioSignature";
import type { KeyDetection } from "@/lib/keyDetect";
import type { PitchCenter, SourceType, UserColorInfluence } from "@/lib/aura";
import { reasonTextFor, type MoodCandidate } from "@/lib/moodDetect";
import {
  addManualMood,
  cacheCandidates,
  clearAudition,
  continueWithoutMoods,
  emptyShapeAuraState,
  keepAudition,
  moodsForPreview,
  moodsForSubmit,
  nextIdea,
  removeMood,
  setLeadMood,
  startReveal,
  swapMood,
  undoMoods,
  type ShapeAuraState,
} from "@/lib/shapeAuraState";
import { MAX_ACCEPTED_MOODS } from "@/lib/moodGroups";
import { useAudioAnalyser } from "@/hooks/useAudioAnalyser";
import { cn } from "@/lib/utils";
import { normalizeCoreShape, type CoreShape } from "@/lib/coreShape";
import type { VisualStyle } from "@/lib/visualStyle";

export type MoodRevealHandleState = ShapeAuraState;

type View = "ready" | "audition" | "browse" | "mix" | "empty-evidence";

function formatStamp(sec: number): string {
  const s = Math.max(0, sec);
  const m = Math.floor(s / 60);
  const r = Math.floor(s % 60);
  return `${m}:${r.toString().padStart(2, "0")}`;
}

function prefersReducedMotion() {
  if (typeof window === "undefined" || !window.matchMedia) return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

const ROLE_HINT = [
  "Lead sets personality and motion",
  "Second tints the halo",
  "Third adjusts surface texture",
  "Fourth accents particles",
];

export function MoodReveal({
  audio,
  audioUrl,
  analyzing,
  candidates,
  state,
  onStateChange,
  title,
  artist,
  features,
  audioId,
  keyDetection,
  pitchCenter,
  sourceType,
  colorInfluence,
  bands,
  hasVocals,
  seed,
  coreShape,
  visualStyle,
  previewExtra,
  children,
}: {
  audio: File | null;
  audioUrl: string | null;
  analyzing: boolean;
  candidates: MoodCandidate[];
  state: ShapeAuraState;
  onStateChange: (next: ShapeAuraState) => void;
  title: string;
  artist: string;
  features: AudioFeatures | null;
  audioId: AudioIdentity | null;
  keyDetection: KeyDetection | null;
  pitchCenter: PitchCenter | null;
  sourceType: SourceType;
  colorInfluence: UserColorInfluence;
  bands: import("@/lib/auraBands").BandsConfig;
  hasVocals: boolean;
  seed: number;
  coreShape?: CoreShape | unknown;
  visualStyle?: VisualStyle;
  previewExtra?: ReactNode;
  children?: ReactNode;
}) {
  const [view, setView] = useState<View>("ready");
  const [withMood, setWithMood] = useState(true);
  const [playing, setPlaying] = useState(false);
  const [browsePreview, setBrowsePreview] = useState<string | null>(null);
  const [roleHint, setRoleHint] = useState<string | null>(null);
  const [swapIncoming, setSwapIncoming] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const stopTimer = useRef<number | null>(null);
  const { analyserRef, metricsRef, ensureGraph, resume } = useAudioAnalyser(audioRef);
  const reduced = prefersReducedMotion();

  const stopPlayback = () => {
    if (stopTimer.current != null) {
      window.clearTimeout(stopTimer.current);
      stopTimer.current = null;
    }
    const el = audioRef.current;
    if (el) {
      el.pause();
    }
    setPlaying(false);
  };

  useEffect(() => () => stopPlayback(), []);
  useEffect(() => {
    stopPlayback();
  }, [audio, audioUrl]);

  const previewMoods = useMemo(() => {
    if (view === "audition") return moodsForPreview(state, withMood);
    if (browsePreview && !state.acceptedMoods.includes(browsePreview) && state.acceptedMoods.length < MAX_ACCEPTED_MOODS) {
      return [...state.acceptedMoods, browsePreview];
    }
    return moodsForSubmit(state);
  }, [view, state, withMood, browsePreview]);

  const preview = useMemo(
    () =>
      generateAura(
        generateAuraInputFromCreate({
          id: title + artist,
          title: title || "Untitled",
          artist: artist || "Unknown",
          moods: previewMoods,
          keyDetection,
          pitchCenter,
          features,
          audioId,
          sourceType,
          userColorInfluence: colorInfluence,
        }),
      ),
    [title, artist, previewMoods, keyDetection, pitchCenter, features, audioId, sourceType, colorInfluence],
  );

  const hearPart = async () => {
    const cand = state.currentAudition;
    const el = audioRef.current;
    if (!cand || !el || !audioUrl) return;
    stopPlayback();
    ensureGraph();
    await resume();
    const start = Math.max(0, cand.startSec);
    const end = Math.min(cand.endSec, start + 6);
    try {
      el.currentTime = start;
      await el.play();
      setPlaying(true);
      const ms = Math.max(250, (end - start) * 1000);
      stopTimer.current = window.setTimeout(() => {
        stopPlayback();
      }, ms);
    } catch {
      setPlaying(false);
    }
  };

  const accepted = state.acceptedMoods;
  const audition = state.currentAudition;

  const goReady = () => {
    stopPlayback();
    onStateChange(clearAudition(state));
    setView("ready");
  };

  return (
    <div className="pb-[calc(var(--mobile-nav-clearance)+0.5rem)] md:pb-2 max-lg:flex max-lg:max-h-[calc(100svh-5.5rem)] max-lg:flex-col max-lg:overflow-hidden lg:grid lg:grid-cols-[minmax(240px,300px)_minmax(0,1fr)] lg:items-start lg:gap-8" data-testid="mood-reveal">
      {audioUrl && (
        <audio
          ref={audioRef}
          src={audioUrl}
          preload="metadata"
          className="hidden"
          onEnded={() => setPlaying(false)}
        />
      )}

      <div
        data-testid="shape-preview-pin"
        className="z-30 mb-3 flex w-full shrink-0 flex-col items-center gap-1 overflow-hidden rounded-3xl bg-background px-2 py-1.5 shadow-[0_12px_32px_-18px_rgba(0,0,0,0.85)] lg:sticky lg:top-24 lg:mb-0 lg:gap-2 lg:py-2"
      >
        <Aurascope
          aura={{
            id: "create-preview",
            palette: preview.palette,
            seed,
            colors: visualStyle ? vividPlanetAuraColors(preview.colors, seed) ?? preview.colors : preview.colors,
            moods: previewMoods,
            energy: features?.energy,
            hasVocals,
            bands,
            coreShape: normalizeCoreShape(coreShape),
            visualStyle,
          }}
          size="medium"
          mode="card"
          showLabel={false}
          dimension="min(38vw, 156px)"
          animate={!analyzing && (playing || !reduced)}
          isPlaying={playing}
          spinnable
          audioAnalysisData={playing ? { analyser: analyserRef, metricsRef } : undefined}
        />
        <div className="text-center">
          <div className="text-xs font-medium text-muted-foreground">Aura preview</div>
          <div className="mt-1 font-display text-base text-foreground">Name unrevealed</div>
        </div>
        {previewExtra}
      </div>

      <div className="space-y-4 max-lg:min-h-0 max-lg:flex-1 max-lg:overflow-y-auto max-lg:overscroll-contain">
      {analyzing && (
        <p className="text-center text-xs text-muted-foreground" role="status">
          Listening for details…
        </p>
      )}

      {view === "ready" && (
        <div className="grid gap-2">
          <button
            type="button"
            className="min-h-11 rounded-full bg-aura-gradient px-4 text-sm font-medium text-primary-foreground"
            onClick={() => {
              const cached = state.candidates.length ? state : cacheCandidates(state, candidates);
              if (cached.candidates.length === 0) {
                onStateChange(cached);
                setView(analyzing ? "browse" : "empty-evidence");
                return;
              }
              onStateChange(startReveal(cached));
              setView("audition");
            }}
          >
            Reveal moods
          </button>
          <button
            type="button"
            className="min-h-11 rounded-full border border-border/70 px-4 text-sm"
            onClick={() => setView("browse")}
          >
            Choose my own
          </button>
          <button
            type="button"
            className="min-h-11 rounded-full px-4 text-sm text-muted-foreground hover:text-foreground"
            onClick={() => {
              onStateChange(continueWithoutMoods(state));
              setView("ready");
            }}
          >
            Continue without moods
          </button>
        </div>
      )}

      {view === "empty-evidence" && (
        <div className="space-y-3 text-center">
          <p className="font-display text-lg">What word would you give it?</p>
          <button
            type="button"
            className="min-h-11 rounded-full border border-border/70 px-4 text-sm"
            onClick={() => setView("browse")}
          >
            Choose my own
          </button>
          <button
            type="button"
            className="min-h-11 rounded-full px-4 text-sm text-muted-foreground"
            onClick={() => {
              onStateChange(continueWithoutMoods(state));
              setView("ready");
            }}
          >
            Continue without moods
          </button>
        </div>
      )}

      {view === "audition" && audition && (
        <div className="space-y-3" data-testid="mood-audition">
          <div className="text-center">
            <p className="font-display text-2xl">{audition.moodId}</p>
            <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
              {reasonTextFor(audition.reasonCode, audition.moodId)}
            </p>
            <p className="mt-1 text-xs tabular-nums text-muted-foreground">
              {formatStamp(audition.startSec)}–{formatStamp(audition.endSec)}
            </p>
          </div>
          <div className="flex flex-wrap justify-center gap-2">
            {playing ? (
              <button
                type="button"
                className="inline-flex min-h-11 items-center gap-2 rounded-full border border-border/70 px-4 text-sm"
                onClick={stopPlayback}
              >
                <Pause className="h-4 w-4" /> Stop
              </button>
            ) : (
              <button
                type="button"
                className="inline-flex min-h-11 items-center gap-2 rounded-full border border-border/70 px-4 text-sm"
                onClick={() => void hearPart()}
                disabled={!audioUrl}
              >
                <Play className="h-4 w-4" /> Hear this part
              </button>
            )}
          </div>
          <div className="flex justify-center gap-1 rounded-full glass p-1" role="group" aria-label="Preview with or before mood">
            <button
              type="button"
              className={cn("min-h-9 rounded-full px-3 text-xs", !withMood && "bg-foreground/10")}
              onClick={() => setWithMood(false)}
            >
              Before
            </button>
            <button
              type="button"
              className={cn("min-h-9 rounded-full px-3 text-xs", withMood && "bg-foreground/10")}
              onClick={() => setWithMood(true)}
            >
              With mood
            </button>
          </div>
          <div className="grid gap-2">
            <button
              type="button"
              className="min-h-11 rounded-full bg-aura-gradient px-4 text-sm font-medium text-primary-foreground"
              onClick={() => {
                if (accepted.length >= MAX_ACCEPTED_MOODS && !accepted.includes(audition.moodId)) {
                  setSwapIncoming(audition.moodId);
                  return;
                }
                onStateChange(keepAudition(state));
              }}
            >
              Keep {audition.moodId}
            </button>
            <button
              type="button"
              className="min-h-11 rounded-full border border-border/70 px-4 text-sm"
              onClick={() => {
                stopPlayback();
                const next = nextIdea(state);
                onStateChange(next);
                if (!next.currentAudition) setView("mix");
              }}
            >
              Next idea
            </button>
            <button
              type="button"
              className="min-h-11 rounded-full px-4 text-sm text-muted-foreground"
              onClick={() => {
                stopPlayback();
                setView("mix");
              }}
            >
              See my mix
            </button>
          </div>
        </div>
      )}

      {view === "audition" && !audition && (
        <div className="space-y-3 text-center">
          <p className="text-sm text-muted-foreground">No more ideas from the sound.</p>
          <button type="button" className="min-h-11 rounded-full border border-border/70 px-4 text-sm" onClick={() => setView("mix")}>
            See my mix
          </button>
        </div>
      )}

      {(view === "browse" || view === "mix") && (
        <div className="space-y-3">
          {accepted.length > 0 && (
            <div className="space-y-2">
              <div className="flex flex-wrap gap-2">
                {accepted.map((m, i) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => {
                      onStateChange(setLeadMood(state, m));
                      setRoleHint(ROLE_HINT[0]);
                    }}
                    className="inline-flex min-h-9 items-center gap-1.5 rounded-full bg-aura-gradient px-3 text-xs text-primary-foreground"
                    aria-label={i === 0 ? `${m}, Lead` : `Make ${m} the Lead`}
                  >
                    {m}
                    {i === 0 && <span className="rounded-full bg-background/20 px-1.5 text-[10px] uppercase tracking-wide">Lead</span>}
                  </button>
                ))}
              </div>
              {roleHint && <p className="text-[11px] text-muted-foreground">{roleHint}</p>}
              <p className="text-[11px] leading-relaxed text-muted-foreground">
                Lead sets personality and motion. The second word tints the halo, the third adjusts surface texture, and the fourth accents particles.
              </p>
              <div className="flex flex-wrap gap-2">
                {accepted.map((m) => (
                  <button
                    key={`rm-${m}`}
                    type="button"
                    className="min-h-9 rounded-full border border-border/70 px-3 text-xs"
                    onClick={() => onStateChange(removeMood(state, m))}
                  >
                    Remove {m}
                  </button>
                ))}
                <button
                  type="button"
                  className="min-h-9 rounded-full px-3 text-xs text-muted-foreground"
                  onClick={() => onStateChange(undoMoods(state))}
                  disabled={state.history.length === 0}
                >
                  Undo
                </button>
              </div>
            </div>
          )}

          {view === "browse" && (
            <MoodPicker
              value={accepted}
              grouped
              swapAtMax
              glowColor={preview.colors?.glow}
              onPreview={setBrowsePreview}
              onChange={(next) => {
                if (next.length > accepted.length) {
                  const added = next.find((m) => !accepted.includes(m));
                  if (added) onStateChange(addManualMood(state, added));
                } else if (next.length < accepted.length) {
                  const removed = accepted.find((m) => !next.includes(m));
                  if (removed) onStateChange(removeMood(state, removed));
                } else {
                  const swappedOut = accepted.find((m) => !next.includes(m));
                  const swappedIn = next.find((m) => !accepted.includes(m));
                  if (swappedOut && swappedIn) onStateChange(swapMood(state, swappedOut, swappedIn));
                }
              }}
            />
          )}

          {view === "mix" && (
            <>
              <button
                type="button"
                className="min-h-11 w-full rounded-full border border-border/70 px-4 text-sm"
                onClick={() => setView("browse")}
              >
                Browse all 54 words
              </button>
              <MoodPicker
                value={accepted}
                grouped
                swapAtMax
                glowColor={preview.colors?.glow}
                onPreview={setBrowsePreview}
                onChange={(next) => {
                  if (next.length > accepted.length) {
                    const added = next.find((m) => !accepted.includes(m));
                    if (added) onStateChange(addManualMood(state, added));
                  } else if (next.length < accepted.length) {
                    const removed = accepted.find((m) => !next.includes(m));
                    if (removed) onStateChange(removeMood(state, removed));
                  } else {
                    const swappedOut = accepted.find((m) => !next.includes(m));
                    const swappedIn = next.find((m) => !accepted.includes(m));
                    if (swappedOut && swappedIn) onStateChange(swapMood(state, swappedOut, swappedIn));
                  }
                }}
              />
            </>
          )}

          <button
            type="button"
            className="min-h-11 w-full rounded-full bg-aura-gradient px-4 text-sm font-medium text-primary-foreground"
            onClick={goReady}
          >
            Use my mix
          </button>
        </div>
      )}

      {accepted.length > 0 && view === "ready" && (
        <div className="flex flex-wrap justify-center gap-2">
          {accepted.map((m, i) => (
            <span key={m} className="inline-flex min-h-8 items-center gap-1 rounded-full bg-foreground/10 px-3 text-xs">
              {m}
              {i === 0 && <span className="text-[10px] uppercase tracking-wide text-muted-foreground">Lead</span>}
            </span>
          ))}
        </div>
      )}

      {swapIncoming && (
        <div role="dialog" aria-labelledby="keep-swap-title" className="rounded-2xl border border-border/70 p-3">
          <p id="keep-swap-title" className="text-sm">Four words are already kept. Swap one for {swapIncoming}?</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {accepted.map((m) => (
              <button
                key={m}
                type="button"
                className="min-h-9 rounded-full border border-border/70 px-3 text-xs"
                onClick={() => {
                  onStateChange(swapMood(state, m, swapIncoming));
                  setSwapIncoming(null);
                }}
              >
                Replace {m}
              </button>
            ))}
            <button type="button" className="min-h-9 px-3 text-xs text-muted-foreground" onClick={() => setSwapIncoming(null)}>
              Cancel
            </button>
          </div>
        </div>
      )}
      {children}
      </div>
    </div>
  );
}

export { emptyShapeAuraState };
