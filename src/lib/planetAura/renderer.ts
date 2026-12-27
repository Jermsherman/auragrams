import { idleTurnSpeed, motionScale, type PlanetAuraSettings, type SurfaceFinish } from "./settings";
import { applyReactions, idleWaveform, smoothWaveform, type PlanetSignals } from "./signal";
import { TEXTURE_H, TEXTURE_W, buildSurfaceTexture } from "./texture";

const tau = Math.PI * 2;
const clamp = (x: number, min = 0, max = 1) => Math.max(min, Math.min(max, x));

export type PlanetPaintInput = {
  time: number;
  turn: number;
  pulse: number;
  signals: PlanetSignals;
  settings: PlanetAuraSettings;
  reducedMotion: boolean;
};

export type PlanetRenderer = {
  canvas: HTMLCanvasElement;
  diskSize: number;
  lastFrameMs: number;
  avgFrameMs: number;
  setLook: (
    seed: number,
    colors: [string, string, string],
    finish: SurfaceFinish,
    tune?: { scale?: number; contrast?: number; shift?: number },
  ) => void;
  setDiskSize: (size: number) => void;
  paint: (input: PlanetPaintInput) => void;
  paintStatic: (settings: PlanetAuraSettings) => void;
};

function sampleSkin(skin: Uint8ClampedArray, u: number, v: number, offset: number) {
  const x = ((u + offset) % TEXTURE_W + TEXTURE_W) % TEXTURE_W;
  const y = clamp(v, 0, TEXTURE_H - 1.001);
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const x1 = (x0 + 1) % TEXTURE_W;
  const y1 = Math.min(TEXTURE_H - 1, y0 + 1);
  const tx = x - x0;
  const ty = y - y0;
  const i00 = (y0 * TEXTURE_W + x0) * 3;
  const i10 = (y0 * TEXTURE_W + x1) * 3;
  const i01 = (y1 * TEXTURE_W + x0) * 3;
  const i11 = (y1 * TEXTURE_W + x1) * 3;
  const mix = (a: number, b: number, t: number) => a + (b - a) * t;
  return [
    mix(mix(skin[i00], skin[i10], tx), mix(skin[i01], skin[i11], tx), ty),
    mix(mix(skin[i00 + 1], skin[i10 + 1], tx), mix(skin[i01 + 1], skin[i11 + 1], tx), ty),
    mix(mix(skin[i00 + 2], skin[i10 + 2], tx), mix(skin[i01 + 2], skin[i11 + 2], tx), ty),
  ] as const;
}

function geometry(size: number) {
  const table = new Float32Array(size * size * 6);
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      const x = (2 * i + 1) / size - 1;
      const y = (2 * j + 1) / size - 1;
      const rr = x * x + y * y;
      const dist = Math.sqrt(rr);
      if (dist >= 1.035) continue;
      const z = dist < 1 ? Math.sqrt(1 - rr) : 0;
      const u = x * 0.92 - y * 0.392;
      const v = x * 0.392 + y * 0.92;
      const k = (j * size + i) * 6;
      table[k] = TEXTURE_W / 2 + (Math.atan2(u, Math.max(z, 0.001)) * TEXTURE_W) / tau;
      table[k + 1] = TEXTURE_H / 2 + (Math.asin(clamp(v, -1, 1)) * TEXTURE_H) / Math.PI;
      const sun = clamp(-x * 0.52 - y * 0.66 + z * 0.51);
      table[k + 2] = 0.18 + sun * 0.94;
      table[k + 3] = Math.pow(1 - z, 2.6);
      table[k + 4] = Math.pow(sun, 12) * 0.21;
      table[k + 5] = dist <= 0.972 ? 1 : clamp((1.035 - dist) / 0.063);
    }
  }
  return table;
}

export function createPlanetRenderer(opts: {
  seed: number;
  colors: [string, string, string];
  finish: SurfaceFinish;
  diskSize?: number;
  canvas?: HTMLCanvasElement;
}): PlanetRenderer {
  const canvas = opts.canvas ?? document.createElement("canvas");
  if (!canvas.getContext("2d")) {
    throw new Error("Planet canvas is unavailable");
  }
  const disk = document.createElement("canvas");
  if (!disk.getContext("2d")) {
    throw new Error("Planet texture canvas is unavailable");
  }
  let diskSize = opts.diskSize ?? 256;
  let seed = opts.seed;
  let colors = opts.colors;
  let finish = opts.finish;
  let textureTune = { scale: 1, contrast: 1, shift: 0 };
  let skin = buildSurfaceTexture(seed, colors, finish, textureTune);
  let model = geometry(diskSize);
  let img: ImageData | null = null;
  let lastFrameMs = 0;
  let avgFrameMs = 0;
  const idleWave = new Float32Array(96);
  const liveWave = new Float32Array(96);
  const drawWave = new Float32Array(96);
  let halo = 0.08;
  let inner = 0.18;
  let detail = 0.1;
  let ripple = 0;
  let livePeak = 0.12;

  const resizeDisk = (size: number) => {
    diskSize = size;
    disk.width = disk.height = size;
    model = geometry(size);
    const ctx = disk.getContext("2d");
    img = ctx ? ctx.createImageData(size, size) : null;
  };
  resizeDisk(diskSize);

  const paintDisk = (turn: number, time: number, light: number, sparkle: number, finishName: SurfaceFinish) => {
    const ctx = disk.getContext("2d");
    if (!ctx || !img) return;
    const pix = img.data;
    const offset = (turn + time * 0.022) * TEXTURE_W;
    const glassy = finishName === "glassy";
    const smoky = finishName === "smoky";
    for (let k = 0, i = 0; k < model.length; k += 6, i += 4) {
      const cover = model[k + 5];
      if (!cover) {
        pix[i + 3] = 0;
        continue;
      }
      const rgb = sampleSkin(skin, model[k], model[k + 1], offset);
      const l = model[k + 2];
      const edge = model[k + 3];
      const highlight = model[k + 4] * (glassy ? 1.55 : smoky ? 0.55 : 1) * (0.82 + sparkle * 0.28);
      const power = l * (0.94 + light * 0.22) * (smoky ? 0.92 : 1);
      pix[i] = rgb[0] * power + (glassy ? 210 : 235) * edge + highlight * 255;
      pix[i + 1] = rgb[1] * power + (glassy ? 220 : 184) * edge + highlight * 176;
      pix[i + 2] = rgb[2] * power + 255 * edge + highlight * 155 + 11;
      pix[i + 3] = Math.round(cover * 255);
    }
    ctx.putImageData(img, 0, 0);
  };

  const glow = (
    g: CanvasRenderingContext2D,
    x: number,
    y: number,
    r: number,
    color: string,
    opacity: number,
  ) => {
    const tint = color.length === 7 ? color : "#ffe7d2";
    const grad = g.createRadialGradient(x, y, 0, x, y, r);
    grad.addColorStop(0, tint);
    grad.addColorStop(0.22, tint);
    grad.addColorStop(0.55, tint + "66");
    grad.addColorStop(1, tint + "00");
    g.globalAlpha = Math.max(0, Math.min(1, opacity));
    g.fillStyle = grad;
    g.beginPath();
    g.arc(x, y, r, 0, tau);
    g.fill();
  };

  const paint: PlanetRenderer["paint"] = (input) => {
    const t0 = typeof performance !== "undefined" ? performance.now() : 0;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const { settings, reducedMotion } = input;
    const reacted = applyReactions(input.signals, settings.react);
    const spinSpeed = settings.spinSpeed ?? 1;
    const spinDirection = settings.spinDirection === -1 ? -1 : 1;
    const planetScale = settings.planetScale ?? 1;
    const ringTilt = settings.ringTilt ?? -0.345;
    const ringWidth = settings.ringWidth ?? 1;
    const ringDistance = settings.ringDistance ?? 1;
    const motion = reducedMotion ? 0.2 : motionScale(settings.motion) * spinSpeed;
    const live = reacted.live;
    const bassTarget = live ? Math.min(0.72, reacted.bass) * motion : 0.08 * motion;
    const midTarget = live ? reacted.mids : 0.18;
    const highTarget = live ? Math.min(0.7, reacted.highs) * motion : 0.1;
    const attackTarget = live ? reacted.attack * motion : input.pulse;
    halo += (bassTarget - halo) * (live ? 0.12 : 0.18);
    inner += (midTarget - inner) * 0.16;
    detail += (highTarget - detail) * 0.2;
    ripple = Math.max(attackTarget, ripple * (reducedMotion ? 0.4 : 0.78));
    if (!live && input.pulse <= 0.02) ripple *= 0.7;
    const time = reducedMotion ? 0 : input.time;
    const turn = input.turn + (reducedMotion ? 0 : time * idleTurnSpeed(settings.motion) * spinSpeed * spinDirection);
    const painted = settings.colors ?? colors;
    const [gold, rose, violet] = painted;
    const glowTint = settings.glowColor;
    const glowGain = settings.glowIntensity ?? 1;
    if (live) {
      liveWave.set(reacted.waveform);
      smoothWaveform(liveWave, drawWave);
      let peak = 0.04;
      for (let i = 0; i < drawWave.length; i++) {
        peak = Math.max(peak, Math.abs((drawWave[i] ?? 0.5) - 0.5) * 2);
      }
      livePeak += (peak - livePeak) * 0.22;
    } else {
      idleWaveform(seed, time, idleWave);
      drawWave.set(idleWave);
      livePeak = 0.12;
    }
    const waveGain = settings.react.waveform;
    const liveNorm = Math.min(3.4, 0.78 / Math.max(0.08, livePeak));

    paintDisk(turn, time, inner, detail, settings.surface);

    const w = canvas.width;
    const h = canvas.height;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.save();
    ctx.translate(w / 2, h / 2);
    const scale = Math.min(w, h) / 600;
    ctx.scale(scale, scale);

    ctx.globalCompositeOperation = "lighter";
    const dustCount = settings.glow === "ember" ? 54 : 68;
    for (let i = 0; i < dustCount; i++) {
      const p = (seed * 0.17 + i * 2.399) % tau;
      const flicker = 0.5 + 0.5 * Math.cos(time * 2 + p + turn * tau);
      ctx.globalAlpha = (0.12 + 0.38 * flicker) * (0.4 + detail * 0.45);
      ctx.fillStyle = i % 3 ? "#ffe9e1" : "#d4ccff";
      const rr = 0.7 + detail * 0.9;
      const x = Math.cos(p * 3 + i) * (214 + (i % 7) * 8);
      const y = Math.sin(p * 2 + i * 0.7) * (176 + (i % 5) * 8);
      ctx.beginPath();
      ctx.arc(x, y, rr, 0, tau);
      ctx.fill();
    }

    const r = (198 + 10 * halo + 8 * input.pulse) * planetScale;
    const glowA = glowTint ?? rose;
    const glowB = glowTint ?? gold;
    const glowC = glowTint ?? violet;
    if (settings.glow === "aurora") {
      glow(ctx, 0, 0, r * 1.32, glowA, (0.34 + inner * 0.2) * glowGain);
      glow(ctx, -62, -70, 150, glowB, (0.42 + detail * 0.16) * glowGain);
      glow(ctx, 72, 62, 156, glowC, (0.4 + halo * 0.18) * glowGain);
    } else if (settings.glow === "ember") {
      glow(ctx, 0, 0, r * 1.28, glowA, (0.36 + halo * 0.24) * glowGain);
      glow(ctx, -50, -62, 140, glowB, 0.52 * glowGain);
      glow(ctx, 56, 68, 136, glowTint ?? "#ff7a45", (0.3 + inner * 0.16) * glowGain);
    } else {
      glow(ctx, 0, 0, r * 1.3, glowA, (0.38 + inner * 0.2) * glowGain);
      glow(ctx, -58, -74, 148, glowB, 0.54 * glowGain);
      glow(ctx, 68, 68, 152, glowC, (0.42 + detail * 0.2) * glowGain);
    }

    const waveLift = (idx: number) => {
      if (live) {
        const signed = ((drawWave[idx] ?? 0.5) - 0.5) * 2;
        return clamp(22 + signed * liveNorm * 36 * waveGain, 8, 64);
      }
      return clamp(10 + (drawWave[idx] ?? 0.35) * 48 * waveGain, 8, 64);
    };

    const drawRing = (front: boolean) => {
      if (settings.ring === "off") return;
      ctx.save();
      ctx.rotate(ringTilt + 0.04 * Math.sin(turn * tau));
      const orbit = settings.ring === "orbit";
      const rx = (orbit ? 228 : 220) * ringDistance * planetScale;
      const ry = (orbit ? 64 : 58) * ringDistance * planetScale;
      ctx.beginPath();
      ctx.ellipse(0, 0, rx, ry, 0, front ? 0 : Math.PI, front ? Math.PI : tau);
      ctx.lineWidth = (orbit ? 1.6 : 1) * ringWidth;
      ctx.strokeStyle = settings.ringColor ?? (orbit ? "#ffe7d2" : rose);
      ctx.globalAlpha = orbit ? 0.42 : 0.28;
      ctx.stroke();

      const n = drawWave.length;
      if (orbit && waveGain > 0.02) {
        const point = (j: number) => {
          const idx = ((j % n) + n) % n;
          const angle = (idx * tau) / n + turn * tau + time * 0.03;
          const lift = waveLift(idx);
          return {
            x: (rx + lift) * Math.cos(angle),
            y: (ry + lift * 0.4) * Math.sin(angle),
            front: Math.sin(angle) > 0,
          };
        };
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        for (let pass = 0; pass < 2; pass++) {
          ctx.beginPath();
          let drawing = false;
          for (let j = 0; j < n; j++) {
            const prev = point(j - 1);
            const cur = point(j);
            const next = point(j + 1);
            if (cur.front !== front) {
              drawing = false;
              continue;
            }
            const cx = cur.x;
            const cy = cur.y;
            const ex = (cur.x + next.x) / 2;
            const ey = (cur.y + next.y) / 2;
            if (!drawing) {
              ctx.moveTo((prev.x + cur.x) / 2, (prev.y + cur.y) / 2);
              drawing = true;
            }
            ctx.quadraticCurveTo(cx, cy, ex, ey);
          }
          ctx.strokeStyle = pass === 0 ? gold : "#fff6ea";
          ctx.globalAlpha = pass === 0 ? 0.28 : 0.9;
          ctx.lineWidth = (pass === 0 ? 8 : 2.4) * ringWidth;
          ctx.stroke();
        }
      } else if (!orbit) {
        for (let j = 0; j < n; j++) {
          const angle = (j * tau) / n + turn * tau + time * 0.05;
          const s = Math.sin(angle);
          if (s > 0 !== front) continue;
          const lift = waveGain > 0.02 ? waveLift(j) : 16;
          const mag = live ? Math.abs(((drawWave[j] ?? 0.5) - 0.5) * 2) : (drawWave[j] ?? 0.35);
          ctx.globalAlpha = 0.45 + mag * 0.5;
          ctx.fillStyle = j % 3 ? gold : "#ffffff";
          ctx.beginPath();
          ctx.arc((rx + lift) * Math.cos(angle), (ry + lift * 0.4) * s, 2.2 + mag * 2.8, 0, tau);
          ctx.fill();
        }
      }

      const motes = orbit ? 4 : 11;
      for (let j = 0; j < motes; j++) {
        const a = turn * tau + time * 0.13 + j * 2.39 + 0.65;
        if (Math.sin(a) > 0 !== front) continue;
        const x = (rx + 18) * Math.cos(a);
        const y = (ry + 10) * Math.sin(a);
        const sz = j === 0 ? 5 : 2.2;
        glow(ctx, x, y, sz * 4.2, gold, 0.7);
        ctx.globalAlpha = 1;
        ctx.fillStyle = "#fff5ec";
        ctx.beginPath();
        ctx.arc(x, y, sz, 0, tau);
        ctx.fill();
      }
      ctx.restore();
    };

    drawRing(false);
    ctx.globalCompositeOperation = "source-over";
    ctx.globalAlpha = 1;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(disk, -r, -r, 2 * r, 2 * r);
    ctx.globalCompositeOperation = "lighter";
    glow(ctx, -0.55 * r, -0.82 * r, 54 + detail * 22 + ripple * 18, glowB, 0.48 * glowGain);
    if (ripple > 0.06) {
      ctx.beginPath();
      ctx.arc(0, 0, r + 16 + ripple * 36, 0, tau);
      ctx.strokeStyle = "#ffffff";
      ctx.globalAlpha = 0.16 + ripple * 0.28;
      ctx.lineWidth = 2.2;
      ctx.stroke();
    }
    drawRing(true);
    ctx.restore();

    lastFrameMs = (typeof performance !== "undefined" ? performance.now() : 0) - t0;
    avgFrameMs = avgFrameMs ? avgFrameMs * 0.9 + lastFrameMs * 0.1 : lastFrameMs;
  };

  return {
    canvas,
    get diskSize() {
      return diskSize;
    },
    get lastFrameMs() {
      return lastFrameMs;
    },
    get avgFrameMs() {
      return avgFrameMs;
    },
    setLook(nextSeed, nextColors, nextFinish, tune) {
      seed = nextSeed;
      colors = nextColors;
      finish = nextFinish;
      textureTune = {
        scale: tune?.scale ?? 1,
        contrast: tune?.contrast ?? 1,
        shift: tune?.shift ?? 0,
      };
      skin = buildSurfaceTexture(seed, colors, finish, textureTune);
    },
    setDiskSize(size) {
      if (size !== diskSize) resizeDisk(size);
    },
    paint,
    paintStatic(settings) {
      paint({
        time: 0,
        turn: 0.08,
        pulse: 0,
        signals: {
          bass: 0,
          mids: 0.18,
          highs: 0.1,
          attack: 0,
          live: false,
          waveform: idleWave,
        },
        settings,
        reducedMotion: true,
      });
    },
  };
}

export function chooseDiskSize(cssPx: number, dpr: number, lowPower: boolean) {
  const target = Math.round(cssPx * Math.min(dpr, lowPower ? 1.25 : 1.75));
  if (target >= 420) return 256;
  if (target >= 260) return 224;
  return 192;
}
