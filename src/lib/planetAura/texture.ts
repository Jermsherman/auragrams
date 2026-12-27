import type { SurfaceFinish } from "./settings";

const tau = Math.PI * 2;
const mix = (x: number, y: number, t: number) => x + t * (y - x);
const clamp = (x: number, min = 0, max = 1) => Math.max(min, Math.min(max, x));

export const TEXTURE_W = 256;
export const TEXTURE_H = 128;

function random(seed: number) {
  return () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
}

function parseHex(hex: string): [number, number, number] {
  const s = hex.replace("#", "");
  return [parseInt(s.slice(0, 2), 16), parseInt(s.slice(2, 4), 16), parseInt(s.slice(4, 6), 16)];
}

function noiseFactory(seed: number) {
  const rng = random(seed);
  const field = Float32Array.from({ length: 256 * 256 }, () => rng() - 0.5);
  function noise(x: number, y: number) {
    const i = Math.floor(x);
    const j = Math.floor(y);
    let a = x - i;
    let b = y - j;
    a *= a * (3 - 2 * a);
    b *= b * (3 - 2 * b);
    const p = i & 255;
    const q = (i + 1) & 255;
    const s = (j & 255) << 8;
    const u = ((j + 1) & 255) << 8;
    return mix(mix(field[s + p], field[s + q], a), mix(field[u + p], field[u + q], a), b);
  }
  function fbm(x: number, y: number) {
    return noise(x, y) + 0.5 * noise(x * 2, y * 2) + 0.24 * noise(x * 4, y * 4) + 0.11 * noise(x * 8, y * 8);
  }
  return { rng, fbm };
}

/** Equirectangular RGB texture seeded from the song. Same seed + finish always matches. */
export type TextureTune = {
  scale?: number;
  contrast?: number;
  shift?: number;
};

export function buildSurfaceTexture(
  seed: number,
  colors: [string, string, string],
  finish: SurfaceFinish,
  tune: TextureTune = {},
): Uint8ClampedArray {
  const scale = typeof tune.scale === "number" && Number.isFinite(tune.scale) ? tune.scale : 1;
  const contrast = typeof tune.contrast === "number" && Number.isFinite(tune.contrast) ? tune.contrast : 1;
  const shift = typeof tune.shift === "number" && Number.isFinite(tune.shift) ? Math.round(tune.shift) : 0;
  const { rng, fbm } = noiseFactory(((seed >>> 0) + Math.imul(shift, 2654435761)) >>> 0);
  const freq = 1 / Math.max(0.2, scale);
  const cols = ["#0a041b", colors[2], colors[1], colors[0], "#fffbe7"].map(parseHex);
  const pixels = new Uint8ClampedArray(TEXTURE_W * TEXTURE_H * 3);
  const phase = rng() * tau;

  for (let i = 0; i < TEXTURE_W; i++) {
    const angle = (tau * i) / TEXTURE_W;
    const x = Math.cos(angle) * 2.1 * freq;
    const y = Math.sin(angle) * 2.1 * freq;
    for (let j = 0; j < TEXTURE_H; j++) {
      const lat = ((j - TEXTURE_H / 2) / TEXTURE_H) * Math.PI;
      const v = (lat * 3.6 + 0.9 * Math.sin(angle + phase)) * freq;
      const a = fbm(x + 0.45 * v, y + 0.91 * v);
      const b = fbm(y + 0.75 * v + 2 * a, 7 + x - 0.6 * v + a);
      const w = v + 1.5 * a + 0.72 * b;
      const cloud = fbm(x + 2 * b, w * 2.1 + y * 0.85);
      let value: number;
      if (finish === "glassy") {
        const band = 0.5 + 0.5 * Math.sin(lat * 5.2 + a * 1.4);
        value = clamp(0.38 + 0.22 * band + 0.18 * cloud + 0.08 * b - 0.08 * lat, 0, 0.9999);
      } else if (finish === "smoky") {
        const veil = fbm(x * 0.7 + b, y * 0.7 + cloud);
        value = clamp(0.34 + 0.28 * veil + 0.22 * cloud + 0.1 * a - 0.1 * lat, 0, 0.9999);
      } else {
        const vein = Math.pow(0.5 + 0.5 * Math.sin(12 * w + cloud * 5), 9);
        const thread = Math.pow(0.5 + 0.5 * Math.sin(42 * w + cloud * 11), 6);
        value = clamp(
          0.43 -
            0.15 * lat +
            0.15 * Math.sin(2.8 * w) +
            0.42 * cloud +
            0.19 * b +
            0.15 * vein +
            0.091 * thread +
            0.03 * rng(),
          0,
          0.9999,
        );
      }
      value = clamp(0.5 + (value - 0.5) * contrast, 0, 0.9999);
      const scaled = value * 4;
      const k = Math.floor(scaled);
      const t = scaled - k;
      const o = (j * TEXTURE_W + i) * 3;
      pixels[o] = mix(cols[k][0], cols[k + 1][0], t);
      pixels[o + 1] = mix(cols[k][1], cols[k + 1][1], t);
      pixels[o + 2] = mix(cols[k][2], cols[k + 1][2], t);
    }
  }
  return pixels;
}

export function textureFingerprint(pixels: Uint8ClampedArray): number {
  let h = 2166136261;
  for (let i = 0; i < pixels.length; i += 97) {
    h ^= pixels[i];
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}
