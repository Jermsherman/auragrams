import { useEffect, useRef, useState } from "react";
import { subscribeFrame } from "@/lib/rafTicker";
import { normalizeCoreShape, type CoreShape } from "@/lib/coreShape";
import { createCoreRenderer, type CoreRenderer } from "@/lib/coreMesh";
import type { AudioMetrics } from "@/lib/audioBands";
import { CoreArtwork } from "./CoreArtwork";

type Props = {
  shape: CoreShape | unknown;
  primary: string;
  secondary: string;
  glow: string;
  yaw?: number;
  pulse?: number;
  isPlaying?: boolean;
  metricsRef?: React.RefObject<AudioMetrics> | React.MutableRefObject<AudioMetrics>;
  animate?: boolean;
  className?: string;
};

function prefersReducedMotion() {
  if (typeof window === "undefined" || !window.matchMedia) return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function CoreMeshView({
  shape,
  primary,
  secondary,
  glow,
  yaw = 0,
  pulse = 0,
  isPlaying = false,
  metricsRef,
  animate = true,
  className,
}: Props) {
  const core = normalizeCoreShape(shape);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rendererRef = useRef<CoreRenderer | null>(null);
  const [failed, setFailed] = useState(false);
  const yawRef = useRef(yaw);
  const pulseRef = useRef(pulse);
  yawRef.current = yaw;
  pulseRef.current = pulse;

  useEffect(() => {
    if (core === "sphere") return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    let renderer: CoreRenderer | null = null;
    try {
      renderer = createCoreRenderer(canvas);
    } catch {
      renderer = null;
    }
    if (!renderer) {
      setFailed(true);
      return;
    }
    setFailed(false);
    renderer.setShape(core);
    renderer.setColors(primary, secondary, glow);
    rendererRef.current = renderer;

    const reduced = prefersReducedMotion();
    const tick = (now: number) => {
      const el = canvasRef.current;
      const r = rendererRef.current;
      if (!el || !r) return;
      const rect = el.getBoundingClientRect();
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      r.resize(rect.width || 1, rect.height || 1, dpr);
      const m = metricsRef?.current;
      const live = !!(isPlaying && m?.ready);
      const bass = live ? m!.bass : 0;
      const treble = live ? m!.treble : 0;
      const idle = animate && !reduced ? 1 + Math.sin(now / 900) * 0.012 : 1;
      const bassScale = core === "heart" ? 1 + bass * 0.1 : 1 + bass * 0.04;
      const scale = idle * bassScale * (1 + pulseRef.current * 0.06);
      r.draw({
        yaw: yawRef.current,
        pitch: 0,
        scale,
        bass,
        treble: core === "cube" ? treble : treble * 0.35,
        pulse: pulseRef.current,
        time: now / 1000,
      });
    };

    if (!animate || reduced) {
      tick(performance.now());
      return () => {
        renderer?.dispose();
        rendererRef.current = null;
      };
    }
    const stop = subscribeFrame(tick);
    return () => {
      stop();
      renderer?.dispose();
      rendererRef.current = null;
    };
  }, [core, primary, secondary, glow, isPlaying, metricsRef, animate]);

  useEffect(() => {
    rendererRef.current?.setColors(primary, secondary, glow);
  }, [primary, secondary, glow]);

  if (core === "sphere") return null;

  if (failed) {
    return (
      <CoreArtwork
        shape={core}
        primary={primary}
        secondary={secondary}
        glow={glow}
        className={className}
      />
    );
  }

  return (
    <canvas
      ref={canvasRef}
      className={className}
      data-testid={`core-mesh-${core}`}
      data-core-shape={core}
      aria-hidden
      style={{ width: "100%", height: "100%", display: "block" }}
    />
  );
}
