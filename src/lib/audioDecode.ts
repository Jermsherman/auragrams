// Single-decode helper. Every analysis step (identity, key, features, pitch)
// runs off the same AudioBuffer, decoded at one fixed sample rate so the
// readings do not depend on the device's audio hardware.
import { ANALYSIS_SAMPLE_RATE } from "./audioSignature";

type DecodingContext = Pick<BaseAudioContext, "decodeAudioData">;
type AudioWindow = {
  OfflineAudioContext?: typeof OfflineAudioContext;
  webkitOfflineAudioContext?: typeof OfflineAudioContext;
  AudioContext?: typeof AudioContext;
  webkitAudioContext?: typeof AudioContext;
};

let _ctx: AudioContext | null = null;

function fallbackCtx(): AudioContext | null {
  if (_ctx) return _ctx;
  const w = window as unknown as AudioWindow;
  const Ctx = w.AudioContext ?? w.webkitAudioContext;
  if (!Ctx) return null;
  _ctx = new Ctx();
  return _ctx;
}

// Supports both the promise and the older callback form of decodeAudioData.
function decodeWith(ctx: DecodingContext, data: ArrayBuffer): Promise<AudioBuffer> {
  return new Promise<AudioBuffer>((resolve, reject) => {
    const p = ctx.decodeAudioData(data, resolve, reject) as Promise<AudioBuffer> | undefined;
    if (p && typeof p.then === "function") p.then(resolve, reject);
  });
}

export async function decodeArrayBuffer(data: ArrayBuffer): Promise<AudioBuffer | null> {
  if (typeof window === "undefined") return null;
  const w = window as unknown as AudioWindow;
  const Offline = w.OfflineAudioContext ?? w.webkitOfflineAudioContext;
  if (Offline) {
    try {
      return await decodeWith(new Offline(1, 1, ANALYSIS_SAMPLE_RATE), data.slice(0));
    } catch (e) {
      console.warn("[decode] fixed-rate decode failed", e);
    }
  }
  const ctx = fallbackCtx();
  if (!ctx) return null;
  try {
    return await decodeWith(ctx, data.slice(0));
  } catch (e) {
    console.warn("[decode] failed", e);
    return null;
  }
}

export async function decodeOnce(file: Blob): Promise<AudioBuffer | null> {
  try {
    return await decodeArrayBuffer(await file.arrayBuffer());
  } catch (e) {
    console.warn("[decodeOnce] failed", e);
    return null;
  }
}
