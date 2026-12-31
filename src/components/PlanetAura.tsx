import { useEffect, useRef, useState, type CSSProperties, type RefObject } from "react";
import { cn } from "@/lib/utils";
import { subscribeFrame } from "@/lib/rafTicker";
import {
  DEFAULT_PLANET_SETTINGS,
  chooseDiskSize,
  createLiveSignalState,
  createPlanetRenderer,
  createPlanetSignals,
  normalizePlanetSettings,
  readLiveSignals,
  type PlanetAuraSettings,
  type PlanetRenderer,
} from "@/lib/planetAura";

type Props = {
  seed: number;
  colors: [string, string, string] | string[];
  settings?: PlanetAuraSettings;
  analyser?: AnalyserNode | null;
  analyserRef?: RefObject<AnalyserNode | null>;
  playing?: boolean;
  animate?: boolean;
  size?: number | string;
  className?: string;
  label?: string;
  showFrameTime?: boolean;
  /** Wait until the orb is near the viewport before building its texture. */
  deferUntilVisible?: boolean;
  /** Static images and weak-device fallback use a fixed pose. */
  staticPose?: boolean;
};

function prefersReducedMotion() {
  if (typeof window === "undefined" || !window.matchMedia) return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function asTriple(colors: [string, string, string] | string[]): [string, string, string] {
  return [colors[0] || "#ffc37c", colors[1] || "#fb507d", colors[2] || "#7436b9"];
}

/** Sphere-only Aura. Drag sideways to spin, tap to ripple, arrows and space for keyboard. */
export function PlanetAura({
  seed,
  colors,
  settings,
  analyser = null,
  analyserRef,
  playing = false,
  animate = true,
  size = "min(78vw, 320px)",
  className,
  label = "Aura sphere",
  showFrameTime = false,
  deferUntilVisible = false,
  staticPose = false,
}: Props) {
  const hostRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const turnRef = useRef(0.08);
  const pulseRef = useRef(0);
  const spinVelRef = useRef(0);
  const dragRef = useRef<{ id: number; x: number; y: number; moved: boolean; last: number } | null>(null);
  const visibleRef = useRef(!deferUntilVisible);
  const look = normalizePlanetSettings(settings ?? DEFAULT_PLANET_SETTINGS);
  const triple = asTriple(colors);
  const lookRef = useRef(look);
  const tripleRef = useRef(triple);
  const seedRef = useRef(seed);
  const paintStaticRef = useRef<(() => void) | null>(null);
  lookRef.current = look;
  tripleRef.current = triple;
  seedRef.current = seed;
  const [ready, setReady] = useState(!deferUntilVisible);
  const [failed, setFailed] = useState(false);
  const [frameMs, setFrameMs] = useState(0);
  const dim = typeof size === "number" ? `${size}px` : size;
  const glowTint = look.glowColor ?? triple[0];
  const fallbackStyle: CSSProperties = {
    background: `radial-gradient(circle at 32% 28%, ${triple[0]}, ${triple[1]} 46%, ${triple[2]} 78%)`,
  };

  useEffect(() => {
    const host = hostRef.current;
    if (!host || typeof IntersectionObserver === "undefined") {
      setReady(true);
      visibleRef.current = true;
      return;
    }
    const io = new IntersectionObserver(
      ([entry]) => {
        const on = !!entry?.isIntersecting;
        visibleRef.current = on;
        if (on) setReady(true);
      },
      { rootMargin: "120px" },
    );
    io.observe(host);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    if (!ready) return;
    const canvas = canvasRef.current;
    if (!canvas) {
      setFailed(true);
      return;
    }
    let renderer: PlanetRenderer | null = null;
    let cancelled = false;
    let stop: (() => void) | null = null;
    let ro: ResizeObserver | null = null;
    const onContextLost = (event: Event) => {
      event.preventDefault();
      setFailed(true);
    };
    canvas.addEventListener("contextlost", onContextLost);
    hostRef.current?.removeAttribute("data-painted");
    const fallback = hostRef.current?.querySelector<HTMLElement>("[data-planet-fallback]");
    if (fallback) fallback.hidden = false;

    const timer = window.setTimeout(() => {
      if (cancelled) return;
      const startLook = lookRef.current;
      const startColors = startLook.colors ?? tripleRef.current;
      try {
        if (!canvas.getContext("2d")) throw new Error("Planet canvas is unavailable");
        renderer = createPlanetRenderer({
          seed: seedRef.current,
          colors: startColors,
          finish: startLook.surface,
          diskSize: 192,
          canvas,
        });
        renderer.setLook(seedRef.current, startColors, startLook.surface, {
          scale: startLook.textureScale,
          contrast: startLook.contrast,
          shift: startLook.textureShift,
        });
      } catch {
        setFailed(true);
        return;
      }

      const reduced = prefersReducedMotion() || !animate || staticPose;
      let poseOnly = reduced;
      let slowFrames = 0;
      const signals = createPlanetSignals();
      const live = createLiveSignalState();
      let lastReport = 0;
      let fitted = false;
      let textureKey = "";

      const blit = () => {
        hostRef.current?.setAttribute("data-painted", "true");
        const fallbackEl = hostRef.current?.querySelector<HTMLElement>("[data-planet-fallback]");
        if (fallbackEl) fallbackEl.hidden = true;
      };

      let paintOnce = (_now: number) => {};
      const fit = () => {
        if (!renderer) return;
        const css = hostRef.current?.clientWidth || 280;
        const dpr = Math.min(window.devicePixelRatio || 1, 1.75);
        const next = Math.min(640, Math.max(2, Math.round(css * dpr)));
        const resized = canvas.width !== next || canvas.height !== next;
        if (resized) {
          canvas.width = next;
          canvas.height = next;
        }
        canvas.style.width = `${css}px`;
        canvas.style.height = `${css}px`;
        const low = css < 280 || (navigator.hardwareConcurrency || 8) <= 4;
        renderer.setDiskSize(chooseDiskSize(css, dpr, low));
        fitted = true;
        if (resized) paintOnce(performance.now());
      };

      const syncLook = () => {
        if (!renderer) return lookRef.current;
        const next = lookRef.current;
        const nextColors = next.colors ?? tripleRef.current;
        const nextKey = `${seedRef.current}|${next.surface}|${next.textureScale}|${next.contrast}|${next.textureShift}|${nextColors.join(",")}`;
        if (nextKey !== textureKey) {
          textureKey = nextKey;
          renderer.setLook(seedRef.current, nextColors, next.surface, {
            scale: next.textureScale,
            contrast: next.contrast,
            shift: next.textureShift,
          });
        }
        return next;
      };

      paintOnce = (now: number) => {
        if (!renderer) return;
        try {
        const next = syncLook();
        if (!fitted) fit();
        if (renderer.canvas !== canvas && (renderer.canvas.width !== canvas.width || renderer.canvas.height !== canvas.height)) {
          renderer.canvas.width = canvas.width;
          renderer.canvas.height = canvas.height;
        }
        const liveAnalyser = analyserRef?.current ?? analyser;
        if (playing && liveAnalyser) readLiveSignals(liveAnalyser, live, signals, now);
        else {
          signals.live = false;
          signals.bass = signals.mids = signals.highs = signals.attack = 0;
        }
        renderer.paint({
          time: now / 1000,
          turn: turnRef.current,
          pulse: pulseRef.current,
          signals,
          settings: next,
          reducedMotion: reduced,
        });
        blit();
        } catch {
          setFailed(true);
        }
        if (showFrameTime && now - lastReport > 400) {
          lastReport = now;
          setFrameMs(renderer.avgFrameMs);
        }
        canvas.dataset.frameMs = renderer.avgFrameMs.toFixed(2);
      };

      fit();
      ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(() => fit()) : null;
      if (hostRef.current) ro?.observe(hostRef.current);

      if (reduced) {
        renderer.canvas.width = canvas.width;
        renderer.canvas.height = canvas.height;
        const paintStatic = () => {
          try {
            renderer?.paintStatic(syncLook());
            blit();
            if (renderer) canvas.dataset.frameMs = renderer.lastFrameMs.toFixed(2);
          } catch {
            setFailed(true);
          }
        };
        paintStaticRef.current = paintStatic;
        paintStatic();
        return;
      }

      paintOnce(performance.now());
      stop = subscribeFrame((now) => {
        if (!visibleRef.current || document.hidden) return;
        if (pulseRef.current > 0) pulseRef.current = Math.max(0, pulseRef.current - 0.08);
        if (!dragRef.current && Math.abs(spinVelRef.current) > 0.0004) {
          turnRef.current += spinVelRef.current;
          spinVelRef.current *= 0.92;
        }
        if (poseOnly) {
          try {
            renderer?.paintStatic(syncLook());
            blit();
          } catch {
            setFailed(true);
          }
          return;
        }
        paintOnce(now);
        if (renderer && renderer.avgFrameMs > 16 && renderer.diskSize > 192) {
          renderer.setDiskSize(192);
        } else if (renderer && renderer.avgFrameMs > 28) {
          slowFrames += 1;
          if (slowFrames > 24) poseOnly = true;
        } else {
          slowFrames = 0;
        }
      });
    }, 0);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      stop?.();
      ro?.disconnect();
      canvas.removeEventListener("contextlost", onContextLost);
      paintStaticRef.current = null;
    };
  }, [ready, analyser, analyserRef, playing, animate, showFrameTime, staticPose]);

  useEffect(() => {
    paintStaticRef.current?.();
  }, [
    seed,
    triple[0],
    triple[1],
    triple[2],
    look.surface,
    look.ring,
    look.glow,
    look.motion,
    look.react.bass,
    look.react.mids,
    look.react.highs,
    look.react.attacks,
    look.react.waveform,
    look.colors?.[0],
    look.colors?.[1],
    look.colors?.[2],
    look.textureScale,
    look.contrast,
    look.textureShift,
    look.ringColor,
    look.ringTilt,
    look.ringWidth,
    look.ringDistance,
    look.glowColor,
    look.glowIntensity,
    look.spinSpeed,
    look.spinDirection,
    look.planetScale,
  ]);

  const pulse = () => {
    pulseRef.current = 1;
  };

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    spinVelRef.current = 0;
    dragRef.current = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false, last: e.clientX };
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* capture unavailable */
    }
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    if (!d || d.id !== e.pointerId) return;
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    if (Math.abs(dx) > 3 || Math.abs(dy) > 3) d.moved = true;
    if (Math.abs(dy) > Math.abs(dx) && Math.abs(dy) > 8) return;
    turnRef.current += dx * 0.0045;
    spinVelRef.current = dx * 0.0045;
    d.x = e.clientX;
    d.y = e.clientY;
  };

  const onPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    if (!d || d.id !== e.pointerId) return;
    const tapped = !d.moved;
    dragRef.current = null;
    if (tapped) pulse();
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
      e.preventDefault();
      turnRef.current += e.key === "ArrowRight" ? 0.08 : -0.08;
    }
    if (e.key === " " || e.key === "Enter") {
      e.preventDefault();
      pulse();
    }
  };

  return (
    <div
      ref={hostRef}
      className={cn("relative grid place-items-center overflow-visible", className)}
      style={{ width: dim, height: dim }}
    >
      <div
        aria-hidden
        className="pointer-events-none absolute inset-[-14%] -z-10 rounded-full blur-3xl"
        style={{
          background: `radial-gradient(circle, color-mix(in oklab, ${glowTint} 55%, transparent), transparent 68%)`,
        }}
      />
      {failed ? (
        <div
          className="h-full w-full rounded-full shadow-[0_0_80px_-18px_rgba(255,180,140,0.7)]"
          style={fallbackStyle}
          role="img"
          aria-label={label}
          data-painted="true"
          data-testid="planet-fallback"
        />
      ) : (
        <div
          tabIndex={0}
          role="img"
          aria-label={`${label}. Drag sideways or use arrow keys to spin. Tap, space, or enter to send a ripple.`}
          data-testid="planet-aura"
          data-renderer="planet-v1"
          className="relative h-full w-full cursor-grab touch-pan-y select-none outline-hidden active:cursor-grabbing focus-visible:ring-2 focus-visible:ring-ring"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          onKeyDown={onKeyDown}
        >
          <div
            data-planet-fallback
            className="pointer-events-none absolute inset-[12%] rounded-full shadow-[0_0_80px_-18px_rgba(255,180,140,0.7)]"
            style={fallbackStyle}
            aria-hidden
          />
          {ready && <canvas ref={canvasRef} className="relative z-10 h-full w-full" />}
        </div>
      )}
      {showFrameTime && (
        <p className="pointer-events-none absolute -bottom-6 text-[10px] text-muted-foreground">
          {frameMs.toFixed(1)} ms/frame
        </p>
      )}
    </div>
  );
}
