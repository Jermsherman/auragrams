import { useCallback, useEffect, useRef } from "react";
import { subscribeFrame } from "@/lib/rafTicker";

const DEG_PER_PX = 0.45;
/** Velocity kept per millisecond of coasting. */
const FRICTION = 0.9965;

function reducedMotion() {
  return (
    typeof window !== "undefined" &&
    !!window.matchMedia &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

/**
 * Lets an element be spun by dragging sideways, with inertia on release.
 * Writes the angle to the `--spin` CSS variable on the target element.
 * Vertical drags are left to the page so touch scrolling still works, and
 * visitors who prefer reduced motion get direct rotation with no coasting.
 */
export function useOrbSpin<T extends HTMLElement>(enabled: boolean) {
  const targetRef = useRef<T | null>(null);
  const angle = useRef(0);
  const velocity = useRef(0); // deg per ms
  const drag = useRef<{ id: number; x: number; t: number } | null>(null);
  const stopCoast = useRef<(() => void) | null>(null);

  const apply = useCallback(() => {
    const el = targetRef.current;
    if (!el) return;
    el.style.setProperty("--spin", `${angle.current.toFixed(2)}deg`);
    el.dataset.spin = angle.current.toFixed(1);
  }, []);

  const halt = useCallback(() => {
    stopCoast.current?.();
    stopCoast.current = null;
  }, []);

  const coast = useCallback(() => {
    halt();
    if (reducedMotion() || Math.abs(velocity.current) < 0.02) return;
    let last = performance.now();
    stopCoast.current = subscribeFrame((now) => {
      const dt = Math.min(48, now - last);
      last = now;
      angle.current += velocity.current * dt;
      velocity.current *= Math.pow(FRICTION, dt);
      apply();
      if (Math.abs(velocity.current) < 0.004) halt();
    });
  }, [apply, halt]);

  useEffect(() => halt, [halt]);

  const onPointerDown = useCallback(
    (e: React.PointerEvent<HTMLElement>) => {
      if (!enabled || (e.pointerType === "mouse" && e.button !== 0)) return;
      halt();
      velocity.current = 0;
      drag.current = { id: e.pointerId, x: e.clientX, t: performance.now() };
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        /* capture unavailable */
      }
    },
    [enabled, halt],
  );

  const onPointerMove = useCallback(
    (e: React.PointerEvent<HTMLElement>) => {
      const d = drag.current;
      if (!d || d.id !== e.pointerId) return;
      const now = performance.now();
      const dx = e.clientX - d.x;
      const dt = Math.max(1, now - d.t);
      angle.current += dx * DEG_PER_PX;
      velocity.current = velocity.current * 0.5 + ((dx * DEG_PER_PX) / dt) * 0.5;
      d.x = e.clientX;
      d.t = now;
      apply();
    },
    [apply],
  );

  const release = useCallback(
    (e: React.PointerEvent<HTMLElement>) => {
      const d = drag.current;
      if (!d || d.id !== e.pointerId) return;
      // A finger held still before lifting should not fling the orb.
      if (performance.now() - d.t > 90) velocity.current = 0;
      drag.current = null;
      coast();
    },
    [coast],
  );

  const onKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLElement>) => {
      if (!enabled) return;
      const dir = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
      if (!dir) return;
      e.preventDefault();
      angle.current += dir * 18;
      velocity.current = dir * 0.12;
      apply();
      coast();
    },
    [enabled, apply, coast],
  );

  return {
    targetRef,
    handlers: enabled
      ? { onPointerDown, onPointerMove, onPointerUp: release, onPointerCancel: release, onKeyDown }
      : {},
  };
}
