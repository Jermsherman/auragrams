import { idleTurnSpeed, motionScale, type PlanetAuraSettings, type SurfaceFinish } from "./settings";
import { applyReactions, idleWaveform, type PlanetSignals } from "./signal";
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
  setLook: (seed: number, colors: [string, string, string], finish: SurfaceFinish) => void;
  setDiskSize: (size: number) => void;
  paint: (input: PlanetPaintInput) => void;
  paintStatic: (settings: PlanetAuraSettings) => void;
};

function geometry(size: number) {
  const table = new Float32Array(size * size * 5);
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      const x = (2 * i + 1) / size - 1;
      const y = (2 * j + 1) / size - 1;
      const rr = x * x + y * y;
      if (rr >= 1) continue;
      const z = Math.sqrt(1 - rr);
      const u = x * 0.92 - y * 0.392;
      const v = x * 0.392 + y * 0.92;
      const k = (j * size + i) * 5;
      table[k] = Math.floor(TEXTURE_W / 2 + (Math.atan2(u, z) * TEXTURE_W) / tau);
      table[k + 1] = Math.floor(TEXTURE_H / 2 + (Math.asin(clamp(v, -1, 1)) * TEXTURE_H) / Math.PI) * TEXTURE_W;
      const sun = clamp(-x * 0.52 - y * 0.66 + z * 0.51);
      table[k + 2] = 0.18 + sun * 0.94;
      table[k + 3] = Math.pow(1 - z, 2.6);
      table[k + 4] = Math.pow(sun, 12) * 0.21;
    }
  }
  return table;
}

export function createPlanetRenderer(opts: {
  seed: number;
  colors: [string, string, string];
  finish: SurfaceFinish;
  diskSize?: number;
}): PlanetRenderer {
  const canvas = document.createElement("canvas");
  const disk = document.createElement("canvas");
  let diskSize = opts.diskSize ?? 256;
  let seed = opts.seed;
  let colors = opts.colors;
  let finish = opts.finish;
  let skin = buildSurfaceTexture(seed, colors, finish);
  let model = geometry(diskSize);
  let img: ImageData | null = null;
  let lastFrameMs = 0;
  let avgFrameMs = 0;
  const idleWave = new Float32Array(96);

  const resizeDisk = (size: number) => {
    diskSize = size;
    disk.width = disk.height = size;
    model = geometry(size);
    const ctx = disk.getContext("2d");
    img = ctx ? ctx.createImageData(size, size) : null;
  };
  resizeDisk(diskSize);

  const paintDisk = (turn: number, time: number, light: number, finishName: SurfaceFinish) => {
    const ctx = disk.getContext("2d");
    if (!ctx || !img) return;
    const pix = img.data;
    const offset = Math.floor((turn + time * 0.022) * TEXTURE_W);
    const glassy = finishName === "glassy";
    const smoky = finishName === "smoky";
    for (let k = 0, i = 0; k < model.length; k += 5, i += 4) {
      const l = model[k + 2];
      if (!l) {
        pix[i + 3] = 0;
        continue;
      }
      const id = (model[k + 1] + ((model[k] + offset) % TEXTURE_W + TEXTURE_W) % TEXTURE_W) * 3;
      const edge = model[k + 3];
      const highlight = model[k + 4] * (glassy ? 1.55 : smoky ? 0.55 : 1);
      const power = l * (0.94 + light * 0.22) * (smoky ? 0.92 : 1);
      pix[i] = skin[id] * power + (glassy ? 210 : 235) * edge + highlight * 255;
      pix[i + 1] = skin[id + 1] * power + (glassy ? 220 : 184) * edge + highlight * 176;
      pix[i + 2] = skin[id + 2] * power + 255 * edge + highlight * 155 + 11;
      pix[i + 3] = 255;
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
    const grad = g.createRadialGradient(x, y, 0, x, y, r);
    grad.addColorStop(0, color);
    grad.addColorStop(1, color + "00");
    g.globalAlpha = opacity;
    g.fillStyle = grad;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  };

  const paint: PlanetRenderer["paint"] = (input) => {
    const t0 = typeof performance !== "undefined" ? performance.now() : 0;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const { settings, reducedMotion } = input;
    const reacted = applyReactions(input.signals, settings.react);
    const motion = reducedMotion ? 0.2 : motionScale(settings.motion);
    const bass = reacted.live ? reacted.bass * motion : 0.08 * motion;
    const mids = reacted.live ? reacted.mids : 0.18;
    const highs = reacted.live ? reacted.highs * motion : 0.1;
    const attack = reacted.live ? reacted.attack * motion : input.pulse;
    const time = reducedMotion ? 0 : input.time;
    const turn = input.turn + (reducedMotion ? 0 : time * idleTurnSpeed(settings.motion));
    const [gold, rose, violet] = colors;
    const wave = reacted.live ? reacted.waveform : idleWave;
    if (!reacted.live) idleWaveform(seed, time, idleWave);

    paintDisk(turn, time, mids, settings.surface);

    const w = canvas.width;
    const h = canvas.height;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.save();
    ctx.translate(w / 2, h / 2);
    const scale = Math.min(w, h) / 720;
    ctx.scale(scale, scale);

    ctx.globalCompositeOperation = "lighter";
    const dustCount = settings.glow === "ember" ? 70 : 90;
    for (let i = 0; i < dustCount; i++) {
      const p = (seed * 0.17 + i * 2.399) % tau;
      const flicker = 0.5 + 0.5 * Math.cos(time * 2 + p + turn * tau);
      ctx.globalAlpha = (0.16 + 0.5 * flicker) * (0.45 + highs * 0.55);
      ctx.fillStyle = i % 3 ? "#ffe9e1" : "#d4ccff";
      const rr = 0.7 + highs * 1.1;
      const x = Math.cos(p * 3 + i) * (250 + (i % 7) * 18);
      const y = Math.sin(p * 2 + i * 0.7) * (210 + (i % 5) * 16);
      ctx.beginPath();
      ctx.arc(x, y, rr, 0, tau);
      ctx.fill();
    }

    const r = 212 + 15 * bass + 10 * input.pulse + 3 * Math.sin(turn * tau * 2);
    if (settings.glow === "aurora") {
      glow(ctx, 0, 0, r * 1.7, rose, 0.38 + mids * 0.22);
      glow(ctx, -90, -100, 250, gold, 0.5 + highs * 0.2);
      glow(ctx, 110, 90, 260, violet, 0.46 + bass * 0.2);
    } else if (settings.glow === "ember") {
      glow(ctx, 0, 0, r * 1.55, rose, 0.4 + bass * 0.28);
      glow(ctx, -70, -90, 220, gold, 0.62);
      glow(ctx, 80, 100, 210, "#ff7a45", 0.34 + mids * 0.18);
    } else {
      glow(ctx, 0, 0, r * 1.62, rose, 0.44 + mids * 0.22);
      glow(ctx, -83, -111, 240, gold, 0.66);
      glow(ctx, 99, 100, 249, violet, 0.5 + highs * 0.29);
    }

    const drawRing = (front: boolean) => {
      if (settings.ring === "off") return;
      ctx.save();
      ctx.rotate(-0.345 + 0.04 * Math.sin(turn * tau));
      const rings = settings.ring === "dust" ? 2 : 3;
      for (let j = 0; j < rings; j++) {
        const rx = 306 + j * 21;
        const ry = 85 + j * 11;
        ctx.beginPath();
        ctx.ellipse(0, 0, rx, ry, 0, front ? 0 : Math.PI, front ? Math.PI : tau);
        ctx.lineWidth = j === 0 ? 1.5 : 0.7;
        ctx.strokeStyle = j === 1 ? rose : "#ffdfcb";
        ctx.globalAlpha = j === 0 ? 0.72 : 0.42;
        ctx.stroke();
      }
      const n = wave.length;
      const spike = settings.ring === "dust" ? 0.55 : 1;
      for (let j = 0; j < n; j++) {
        const angle = (j * tau) / n + turn * tau + time * 0.04;
        const c = Math.cos(angle);
        const s = Math.sin(angle);
        if (s > 0 !== front) continue;
        const level = wave[j] ?? 0;
        const hgt = level * level * (8 + highs * 18) * spike * (0.72 + 0.28 * Math.sin(6 * angle + time * 4));
        ctx.beginPath();
        ctx.moveTo(309 * c, 88 * s);
        ctx.lineTo((309 + hgt) * c, (88 + hgt) * s);
        ctx.strokeStyle = j % 4 ? gold : "#ffffff";
        ctx.globalAlpha = 0.45 + 0.35 * Math.sin(angle) ** 2;
        ctx.lineWidth = 1.6;
        ctx.stroke();
      }
      const motes = settings.ring === "dust" ? 9 : 5;
      for (let j = 0; j < motes; j++) {
        const a = turn * tau + time * 0.13 + j * 2.39 + 0.65;
        if (Math.sin(a) > 0 !== front) continue;
        const x = 327 * Math.cos(a);
        const y = 96 * Math.sin(a);
        const sz = j === 0 ? 6 : 2.5;
        glow(ctx, x, y, sz * 5, gold, 0.75);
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
    ctx.drawImage(disk, -r, -r, 2 * r, 2 * r);
    ctx.globalCompositeOperation = "lighter";
    glow(ctx, -0.55 * r, -0.82 * r, 62 + highs * 30 + attack * 24, gold, 0.53);
    if (attack > 0.08) glow(ctx, 0, 0, r * 1.15, "#ffffff", 0.12 + attack * 0.28);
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
    setLook(nextSeed, nextColors, nextFinish) {
      seed = nextSeed;
      colors = nextColors;
      finish = nextFinish;
      skin = buildSurfaceTexture(seed, colors, finish);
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
  if (target >= 480) return 256;
  if (target >= 280) return 224;
  return 192;
}
