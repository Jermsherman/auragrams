import { useCallback, useEffect, useImperativeHandle, useRef, useState } from "react";
import { AlertCircle, Pause, Pin, Play, Repeat, X } from "lucide-react";
import { configureAnalyser, createAudioMetrics, startMetricsLoop, type AudioMetrics } from "@/lib/audioBands";
import { subscribeFrame } from "@/lib/rafTicker";
import {
  PASSAGE_SECONDS,
  clearPassage,
  leavesPassage,
  loadPassage,
  loopJump,
  passageAt,
  savePassage,
  type Passage,
} from "@/lib/favoritePassage";
import { cn } from "@/lib/utils";

/**
 * AudioUploadPlayer
 * -----------------
 * The transport for an uploaded track: play/pause, a seekable waveform of the
 * whole song, and a favourite passage the listener can pin and loop on this
 * device.
 *
 * Native playback comes first. The Web Audio graph is only created AFTER the
 * user presses Play (so AudioContext.resume() satisfies autoplay policies),
 * and its band levels come from the shared Hz-based analysis in
 * lib/audioBands.
 *
 * The <audio> element is keyed by `src`, so changing the source remounts it;
 * createMediaElementSource() can only be called once per element.
 */

export type AudioUploadFileMeta = {
  name: string;
  type: string;
  size: number;
};

export type AudioDeckHandle = {
  /** Jump to a time in seconds; optionally start playing. */
  seekTo: (seconds: number, play?: boolean) => void;
  /** Current playhead in seconds. */
  getCurrentTime: () => number;
  /** Known duration in seconds, or 0 before metadata. */
  getDuration: () => number;
};

type Props = {
  /** Resolved audio source. Either a remote URL or a blob: URL. */
  src: string;
  fileMeta?: AudioUploadFileMeta | null;
  palette?: string;
  /** Enables the pinned passage, stored on this device under this id. */
  auraId?: string;
  /** Real loudness contour of the whole song (0..255). Omit to show a plain bar. */
  levels?: number[] | null;
  /** Colours for the played part of the waveform. */
  accent?: string;
  glow?: string;
  ref?: React.Ref<AudioDeckHandle>;
  onAnalyserReady?: (analyser: AnalyserNode | null) => void;
  onMetricsReady?: (metrics: React.MutableRefObject<AudioMetrics>) => void;
  onPlayingChange?: (playing: boolean) => void;
  onDuration?: (seconds: number) => void;
  onTimeUpdate?: (seconds: number) => void;
  /** Fired when the current src fails, including an expired signed URL. */
  onPlaybackError?: () => void;
};

const SUPPORTED_MIME_PREFIX = "audio/";

function fmt(t: number) {
  if (!isFinite(t) || t < 0) return "0:00";
  const m = Math.floor(t / 60);
  const s = Math.floor(t % 60);
  return `${m}:${s.toString().padStart(2, "0")}`;
}

export function AudioUploadPlayer({
  src,
  auraId,
  levels,
  accent,
  glow,
  ref,
  onAnalyserReady,
  onMetricsReady,
  onPlayingChange,
  onDuration,
  onTimeUpdate,
  onPlaybackError,
}: Props) {
  const audioRef = useRef<HTMLAudioElement>(null);

  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [lastError, setLastError] = useState<string | null>(null);
  const [passage, setPassage] = useState<Passage | null>(null);
  const [looping, setLooping] = useState(false);
  const passageRef = useRef<Passage | null>(null);
  const loopingRef = useRef(false);
  passageRef.current = passage;
  loopingRef.current = looping;
  const onPlayingChangeRef = useRef(onPlayingChange);
  const onDurationRef = useRef(onDuration);
  const onTimeUpdateRef = useRef(onTimeUpdate);
  const onPlaybackErrorRef = useRef(onPlaybackError);
  onPlayingChangeRef.current = onPlayingChange;
  onDurationRef.current = onDuration;
  onTimeUpdateRef.current = onTimeUpdate;
  onPlaybackErrorRef.current = onPlaybackError;
  const loadedSrcRef = useRef<string | null>(null);

  // --- Web Audio graph (built lazily on first Play) ---
  const ctxRef = useRef<AudioContext | null>(null);
  const sourceRef = useRef<MediaElementAudioSourceNode | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const stopMetricsRef = useRef<(() => void) | null>(null);
  const metricsRef = useRef<AudioMetrics>(createAudioMetrics());

  const teardownGraph = useCallback(() => {
    stopMetricsRef.current?.();
    stopMetricsRef.current = null;
    ctxRef.current?.close().catch(() => {});
    ctxRef.current = null;
    sourceRef.current = null;
    analyserRef.current = null;
    metricsRef.current.ready = false;
  }, []);

  // The audio element remounts with `src`, so the old graph is orphaned.
  useEffect(() => {
    setLastError(null);
    setTime(0);
    setDuration(0);
    setPlaying(false);
    return teardownGraph;
  }, [src, teardownGraph]);

  // The pinned passage belongs to this Aura on this device.
  useEffect(() => {
    setPassage(auraId ? loadPassage(auraId) : null);
    setLooping(false);
  }, [auraId]);

  useEffect(() => {
    const a = audioRef.current;
    if (!a) return;
    const onLoadedMetadata = () => {
      const d = isFinite(a.duration) ? a.duration : 0;
      setDuration(d);
      if (d) onDurationRef.current?.(d);
    };
    const handleTimeUpdate = () => {
      setTime(a.currentTime);
      onTimeUpdateRef.current?.(a.currentTime);
    };
    const onPlay = () => {
      setPlaying(true);
      onPlayingChangeRef.current?.(true);
    };
    const onStop = () => {
      setPlaying(false);
      onPlayingChangeRef.current?.(false);
    };
    const onErr = () => {
      const err = a.error;
      setLastError("This track could not be played. Try again in a moment.");
      console.error("[AudioUploadPlayer] Audio error:", err?.code, err?.message);
      onPlaybackErrorRef.current?.();
    };
    a.addEventListener("loadedmetadata", onLoadedMetadata);
    a.addEventListener("durationchange", onLoadedMetadata);
    a.addEventListener("timeupdate", handleTimeUpdate);
    a.addEventListener("play", onPlay);
    a.addEventListener("pause", onStop);
    a.addEventListener("ended", onStop);
    a.addEventListener("error", onErr);
    if (loadedSrcRef.current !== src) {
      loadedSrcRef.current = src;
      try {
        a.load();
      } catch {
        /* ignore */
      }
    }
    if (isFinite(a.duration) && a.duration > 0) onLoadedMetadata();
    return () => {
      a.removeEventListener("loadedmetadata", onLoadedMetadata);
      a.removeEventListener("durationchange", onLoadedMetadata);
      a.removeEventListener("timeupdate", handleTimeUpdate);
      a.removeEventListener("play", onPlay);
      a.removeEventListener("pause", onStop);
      a.removeEventListener("ended", onStop);
      a.removeEventListener("error", onErr);
    };
  }, [src]);

  // While playing: a smooth playhead, and the loop of the pinned passage.
  useEffect(() => {
    if (!playing) return;
    return subscribeFrame(() => {
      const a = audioRef.current;
      if (!a) return;
      const p = passageRef.current;
      if (p && loopingRef.current) {
        const to = loopJump(a.currentTime, p);
        if (to !== null) a.currentTime = to;
      }
      setTime(a.currentTime);
      onTimeUpdateRef.current?.(a.currentTime);
    }, 20);
  }, [playing]);

  const ensureGraph = useCallback(() => {
    const a = audioRef.current;
    if (!a) return;
    if (ctxRef.current && sourceRef.current && analyserRef.current) return;
    try {
      const Ctx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new Ctx();
      const source = ctx.createMediaElementSource(a);
      const analyser = ctx.createAnalyser();
      configureAnalyser(analyser);
      source.connect(analyser);
      analyser.connect(ctx.destination);

      ctxRef.current = ctx;
      sourceRef.current = source;
      analyserRef.current = analyser;
      // Paused audio reads as silence, so the orb settles back to neutral.
      stopMetricsRef.current = startMetricsLoop(analyser, metricsRef.current, () => !a.paused);

      onAnalyserReady?.(analyser);
      onMetricsReady?.(metricsRef);
    } catch (e) {
      console.warn("[AudioUploadPlayer] Web Audio analyser unavailable", e);
    }
  }, [onAnalyserReady, onMetricsReady]);

  const play = useCallback(async () => {
    const a = audioRef.current;
    if (!a) return;
    setLastError(null);
    // Build the analyser graph inside the user gesture so the AudioContext
    // is allowed to start on iOS / Safari.
    ensureGraph();
    const ctx = ctxRef.current;
    if (ctx && ctx.state === "suspended") {
      try {
        await ctx.resume();
      } catch (e) {
        console.warn("[AudioUploadPlayer] AudioContext resume failed", e);
      }
    }
    try {
      await a.play();
    } catch (e) {
      setLastError("Playback could not start. Tap play to try again.");
      console.error("[AudioUploadPlayer] play() rejected:", e);
    }
  }, [ensureGraph]);

  const toggle = useCallback(() => {
    const a = audioRef.current;
    if (!a) return;
    if (a.paused) void play();
    else a.pause();
  }, [play]);

  const seekTo = useCallback(
    (seconds: number, andPlay = false) => {
      const a = audioRef.current;
      if (!a) return;
      const mediaDuration = isFinite(a.duration) && a.duration > 0 ? a.duration : 0;
      const max = mediaDuration || duration;
      if (!(max > 0)) return;
      const t = Math.max(0, Math.min(max, seconds));
      // Seeking away from a looping passage ends the loop; the pin stays.
      const p = passageRef.current;
      if (p && loopingRef.current && leavesPassage(t, p)) setLooping(false);
      a.currentTime = t;
      setTime(t);
      onTimeUpdateRef.current?.(t);
      if (andPlay && a.paused) void play();
    },
    [duration, play],
  );

  useImperativeHandle(
    ref,
    () => ({
      seekTo,
      getCurrentTime: () => audioRef.current?.currentTime ?? time,
      getDuration: () => {
        const d = audioRef.current?.duration;
        return d && isFinite(d) ? d : duration;
      },
    }),
    [seekTo, time, duration],
  );

  const pinHere = () => {
    const a = audioRef.current;
    const next = passageAt(a?.currentTime ?? time, duration);
    if (!next) return;
    setPassage(next);
    if (auraId) savePassage(auraId, next);
  };
  const unpin = () => {
    setPassage(null);
    setLooping(false);
    if (auraId) clearPassage(auraId);
  };
  const replay = () => {
    if (!passage) return;
    setLooping(true);
    seekTo(passage.start, true);
  };

  const canPin = duration > 0;
  const passageLabel = passage ? `${fmt(passage.start)} – ${fmt(passage.end)}` : "";

  return (
    <div className="w-full select-none">
      {/* key={src} guarantees createMediaElementSource() is never called twice on one element. */}
      <audio ref={audioRef} key={src} src={src} preload="metadata" crossOrigin="anonymous" />

      <div className="flex items-center gap-4 sm:gap-5">
        <button
          type="button"
          onClick={toggle}
          aria-label={playing ? "Pause" : "Play"}
          className="deck-play grid h-16 w-16 shrink-0 place-items-center rounded-full bg-aura-gradient text-primary-foreground press-depth"
        >
          {playing ? <Pause className="h-6 w-6" /> : <Play className="h-6 w-6 translate-x-[2px]" />}
        </button>
        <div className="min-w-0 flex-1">
          <Waveform
            levels={levels ?? null}
            time={time}
            duration={duration}
            passage={passage}
            accent={accent}
            glow={glow}
            onSeek={(t) => seekTo(t)}
          />
          <div className="mt-1.5 flex justify-between text-xs tabular-nums text-muted-foreground">
            <span>{fmt(time)}</span>
            <span>{fmt(duration)}</span>
          </div>
        </div>
      </div>

      {auraId && (
        <div className="mt-4 flex min-h-9 flex-wrap items-center gap-2">
          {passage ? (
            <>
              <button
                type="button"
                onClick={replay}
                aria-label={`Replay your pinned passage, ${passageLabel}`}
                className="inline-flex h-9 items-center gap-2 rounded-full glass px-3.5 text-xs font-medium tabular-nums text-foreground transition-colors hover:bg-foreground/10"
              >
                <Pin className="h-3.5 w-3.5" aria-hidden />
                {passageLabel}
              </button>
              <button
                type="button"
                onClick={() => setLooping((v) => !v)}
                aria-pressed={looping}
                aria-label="Loop pinned passage"
                title="Loop pinned passage"
                className={cn(
                  "grid h-9 w-9 place-items-center rounded-full glass transition-colors hover:bg-foreground/10",
                  looping ? "text-foreground" : "text-muted-foreground",
                )}
              >
                <Repeat className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={pinHere}
                className="inline-flex h-9 items-center rounded-full px-3 text-xs text-muted-foreground transition-colors hover:text-foreground"
              >
                Move here
              </button>
              <button
                type="button"
                onClick={unpin}
                aria-label="Clear pinned passage"
                title="Clear pinned passage"
                className="grid h-9 w-9 place-items-center rounded-full text-muted-foreground transition-colors hover:text-foreground"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={pinHere}
              disabled={!canPin}
              title="Kept on this device"
              className="inline-flex h-9 items-center gap-2 rounded-full glass px-3.5 text-xs text-muted-foreground transition-colors hover:bg-foreground/10 hover:text-foreground disabled:opacity-50"
            >
              <Pin className="h-3.5 w-3.5" aria-hidden />
              {duration > 0 && duration < PASSAGE_SECONDS ? "Pin this track" : "Pin this moment"}
            </button>
          )}
        </div>
      )}

      {lastError && (
        <div
          role="alert"
          className="mt-3 flex items-start gap-2 rounded-xl glass px-3 py-2 text-xs text-foreground/90"
        >
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-destructive" />
          <span className="leading-snug">{lastError}</span>
        </div>
      )}
    </div>
  );
}

/**
 * Seekable picture of the whole song. With `levels` it draws the song's real
 * loudness contour; without them it is a plain progress bar — never a
 * made-up shape.
 */
function Waveform({
  levels,
  time,
  duration,
  passage,
  accent,
  glow,
  onSeek,
}: {
  levels: number[] | null;
  time: number;
  duration: number;
  passage: Passage | null;
  accent?: string;
  glow?: string;
  onSeek: (seconds: number) => void;
}) {
  const boxRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [width, setWidth] = useState(0);
  const dragging = useRef(false);

  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    setWidth(el.clientWidth);
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    const box = boxRef.current;
    if (!canvas || !box || width <= 0) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const height = box.clientHeight;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);

    const base = getComputedStyle(box).color;
    const played = duration > 0 ? Math.min(1, time / duration) : 0;
    const lit = ctx.createLinearGradient(0, 0, width, 0);
    lit.addColorStop(0, glow || base);
    lit.addColorStop(1, accent || glow || base);

    const from = passage && duration > 0 ? (passage.start / duration) * width : -1;
    const to = passage && duration > 0 ? (passage.end / duration) * width : -1;
    if (passage && to > from) {
      ctx.globalAlpha = 0.16;
      ctx.fillStyle = glow || base;
      ctx.beginPath();
      ctx.roundRect(from, 0, Math.max(2, to - from), height, 6);
      ctx.fill();
    }

    if (levels && levels.length > 0) {
      const step = 4;
      const bars = Math.max(1, Math.floor(width / step));
      const mid = height / 2;
      for (let i = 0; i < bars; i++) {
        const a = Math.floor((i / bars) * levels.length);
        const b = Math.max(a + 1, Math.floor(((i + 1) / bars) * levels.length));
        let v = 0;
        for (let k = a; k < b; k++) v = Math.max(v, levels[k] ?? 0);
        const h = Math.max(2, (v / 255) * (height - 4));
        const x = i * step;
        const isPlayed = (x + 1) / width <= played;
        const inPassage = x >= from && x <= to;
        ctx.globalAlpha = isPlayed ? 1 : inPassage ? 0.55 : 0.28;
        ctx.fillStyle = isPlayed ? lit : base;
        ctx.beginPath();
        ctx.roundRect(x, mid - h / 2, 2, h, 1);
        ctx.fill();
      }
    } else {
      const y = height / 2 - 1.5;
      ctx.globalAlpha = 0.2;
      ctx.fillStyle = base;
      ctx.beginPath();
      ctx.roundRect(0, y, width, 3, 1.5);
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.fillStyle = lit;
      ctx.beginPath();
      ctx.roundRect(0, y, Math.max(0, played * width), 3, 1.5);
      ctx.fill();
    }

    // Playhead
    ctx.globalAlpha = 1;
    ctx.fillStyle = base;
    ctx.beginPath();
    ctx.roundRect(Math.max(0, Math.min(width - 2, played * width - 1)), 0, 2, height, 1);
    ctx.fill();
  }, [levels, time, duration, passage, accent, glow, width]);

  const seekFromPointer = (e: React.PointerEvent<HTMLDivElement>) => {
    const el = boxRef.current;
    if (!el || !duration) return;
    const rect = el.getBoundingClientRect();
    onSeek(Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)) * duration);
  };

  return (
    <div
      ref={boxRef}
      role="slider"
      tabIndex={0}
      aria-label="Seek"
      aria-valuemin={0}
      aria-valuemax={Math.round(duration)}
      aria-valuenow={Math.round(time)}
      aria-valuetext={`${fmt(time)} of ${fmt(duration)}`}
      data-waveform={levels && levels.length > 0 ? "song" : "plain"}
      className="relative h-14 w-full cursor-pointer touch-pan-y rounded-lg text-foreground outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
      onPointerDown={(e) => {
        dragging.current = true;
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          /* capture unavailable */
        }
        seekFromPointer(e);
      }}
      onPointerMove={(e) => {
        if (dragging.current) seekFromPointer(e);
      }}
      onPointerUp={() => {
        dragging.current = false;
      }}
      onPointerCancel={() => {
        dragging.current = false;
      }}
      onKeyDown={(e) => {
        if (!duration) return;
        const next =
          e.key === "ArrowRight"
            ? time + 5
            : e.key === "ArrowLeft"
              ? time - 5
              : e.key === "Home"
                ? 0
                : e.key === "End"
                  ? duration
                  : null;
        if (next === null) return;
        e.preventDefault();
        onSeek(next);
      }}
    >
      <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" aria-hidden />
    </div>
  );
}

/** Helper exposed for the upload form: validates that a File is a usable audio file. */
export function validateUploadAudioFile(file: File): string | null {
  if (!file) return "No file selected.";
  const okType = file.type.startsWith(SUPPORTED_MIME_PREFIX);
  const okExt = /\.(mp3|wav|m4a|aac|ogg|webm|flac)$/i.test(file.name);
  if (!okType && !okExt) {
    return "Please upload an audio file (.mp3, .wav, .m4a, .aac, .ogg).";
  }
  return null;
}
