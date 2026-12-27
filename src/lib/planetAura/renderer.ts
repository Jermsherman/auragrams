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
  setLook: (seed: number, colors: [string, string, string], finish: SurfaceFinish) => void;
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
    const grad = g.createRadialGradient(x, y, 0, x, y, r);
    grad.addColorStop(0, color);
    grad.addColorStop(0.42, color);
    grad.addColorStop(1, color + "00");
    g.globalAlpha = opacity;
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
    const motion = reducedMotion ? 0.2 : motionScale(settings.motion);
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
    const turn = input.turn + (reducedMotion ? 0 : time * idleTurnSpeed(settings.motion));
    const [gold, rose, violet] = colors;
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
    const scale = Math.min(w, h) / 920;
    ctx.scale(scale, scale);

    ctx.globalCompositeOperation = "lighter";
    const dustCount = settings.glow === "ember" ? 54 : 68;
    for (let i = 0; i < dustCount; i++) {
      const p = (seed * 0.17 + i * 2.399) % tau;
      const flicker = 0.5 + 0.5 * Math.cos(time * 2 + p + turn * tau);
      ctx.globalAlpha = (0.12 + 0.38 * flicker) * (0.4 + detail * 0.45);
      ctx.fillStyle = i % 3 ? "#ffe9e1" : "#d4ccff";
      const rr = 0.7 + detail * 0.9;
      const x = Math.cos(p * 3 + i) * (230 + (i % 7) * 16);
      const y = Math.sin(p * 2 + i * 0.7) * (190 + (i % 5) * 14);
      ctx.beginPath();
      ctx.arc(x, y, rr, 0, tau);
      ctx.fill();
    }

    const r = 198 + 10 * halo + 8 * input.pulse;
    if (settings.glow === "aurora") {
      glow(ctx, 0, 0, r * 1.55, rose, 0.34 + inner * 0.2);
      glow(ctx, -78, -88, 210, gold, 0.42 + detail * 0.16);
      glow(ctx, 92, 78, 220, violet, 0.4 + halo * 0.18);
    } else if (settings.glow === "ember") {
      glow(ctx, 0, 0, r * 1.42, rose, 0.36 + halo * 0.24);
      glow(ctx, -62, -78, 190, gold, 0.52);
      glow(ctx, 70, 86, 180, "#ff7a45", 0.3 + inner * 0.16);
    } else {
      glow(ctx, 0, 0, r * 1.48, rose, 0.38 + inner * 0.2);
      glow(ctx, -72, -96, 200, gold, 0.54);
      glow(ctx, 86, 86, 210, violet, 0.42 + detail * 0.2);
    }

    const waveLift = (idx: number) => {
      if (live) {
        const signed = ((drawWave[idx] ?? 0.5) - 0.5) * 2;
        return clamp(38 + signed * liveNorm * 62 * waveGain, 10, 148);
      }
      return clamp(14 + (drawWave[idx] ?? 0.35) * 86 * waveGain, 10, 148);
    };

    const drawRing = (front: boolean) => {
      if (settings.ring === "off") return;
      ctx.save();
      ctx.rotate(-0.345 + 0.04 * Math.sin(turn * tau));
      const orbit = settings.ring === "orbit";
      const rx = orbit ? 278 : 262;
      const ry = orbit ? 78 : 68;
      ctx.beginPath();
      ctx.ellipse(0, 0, rx, ry, 0, front ? 0 : Math.PI, front ? Math.PI : tau);
      ctx.lineWidth = orbit ? 1.6 : 1;
      ctx.strokeStyle = orbit ? "#ffe7d2" : rose;
      ctx.globalAlpha = orbit ? 0.42 : 0.28;
      ctx.stroke();

      const n = drawWave.length;
      if (orbit && waveGain > 0.02) {
        ctx.lineCap = "round";
        ctx.beginPath();
        for (let j = 0; j < n; j += 2) {
          const angle = (j * tau) / n + turn * tau + time * 0.03;
          const s = Math.sin(angle);
          if (s > 0 !== front) continue;
          const lift = waveLift(j);
          ctx.moveTo(rx * Math.cos(angle), ry * s);
          ctx.lineTo((rx + lift) * Math.cos(angle), (ry + lift * 0.4) * s);
        }
        ctx.strokeStyle = gold;
        ctx.globalAlpha = 0.55;
        ctx.lineWidth = 2.2;
        ctx.stroke();

        ctx.lineJoin = "round";
        for (let pass = 0; pass < 2; pass++) {
          ctx.beginPath();
          let started = false;
          for (let j = 0; j <= n; j++) {
            const idx = j % n;
            const angle = (idx * tau) / n + turn * tau + time * 0.03;
            const s = Math.sin(angle);
            if (s > 0 !== front && j !== n) {
              started = false;
              continue;
            }
            const lift = waveLift(idx);
            const x = (rx + lift) * Math.cos(angle);
            const y = (ry + lift * 0.4) * s;
            if (!started) {
              ctx.moveTo(x, y);
              started = true;
            } else {
              ctx.lineTo(x, y);
            }
          }
          ctx.strokeStyle = pass === 0 ? gold : "#fff8ef";
          ctx.globalAlpha = pass === 0 ? 0.4 : 0.96;
          ctx.lineWidth = pass === 0 ? 9 : 3.4;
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
    glow(ctx, -0.55 * r, -0.82 * r, 54 + detail * 22 + ripple * 18, gold, 0.48);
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
  if (target >= 420) return 256;
  if (target >= 260) return 224;
  return 192;
}
