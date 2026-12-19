import { useEffect, useRef } from "react";
import { createAudioMetrics, startMetricsLoop, type AudioMetrics } from "@/lib/audioBands";

export type { AudioMetrics } from "@/lib/audioBands";

/**
 * Web Audio API analyser hooked to an <audio> element.
 * Exposes refs (no per-frame React re-renders). Band levels come from the
 * shared Hz-based analysis in lib/audioBands.
 *
 * Call ensureGraph() inside a user gesture (Play tap) so mobile browsers unlock.
 */
export function useAudioAnalyser(audioRef: React.RefObject<HTMLAudioElement | null>) {
  const ctxRef = useRef<AudioContext | null>(null);
  const sourceRef = useRef<MediaElementAudioSourceNode | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const isReadyRef = useRef(false);
  const stopRef = useRef<(() => void) | null>(null);
  const metricsRef = useRef<AudioMetrics>(createAudioMetrics());

  const ensureGraph = () => {
    const audio = audioRef.current;
    if (!audio || ctxRef.current) return;
    try {
      const Ctx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new Ctx();
      const source = ctx.createMediaElementSource(audio);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 2048;
      analyser.smoothingTimeConstant = 0.7;
      source.connect(analyser);
      analyser.connect(ctx.destination);

      ctxRef.current = ctx;
      sourceRef.current = source;
      analyserRef.current = analyser;
      isReadyRef.current = true;
      stopRef.current = startMetricsLoop(analyser, metricsRef.current, () => !audio.paused);
    } catch (e) {
      console.warn("[useAudioAnalyser] analyser unavailable", e);
    }
  };

  const resume = async () => {
    const ctx = ctxRef.current;
    if (ctx && ctx.state === "suspended") {
      try {
        await ctx.resume();
      } catch (e) {
        console.warn("[useAudioAnalyser] resume failed", e);
      }
    }
  };

  useEffect(() => {
    return () => {
      stopRef.current?.();
      stopRef.current = null;
      ctxRef.current?.close().catch(() => {});
      ctxRef.current = null;
      analyserRef.current = null;
      sourceRef.current = null;
      isReadyRef.current = false;
    };
  }, []);

  return { analyserRef, metricsRef, ensureGraph, resume, isReadyRef };
}
