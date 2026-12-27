import { startDemoTone, type DemoTone } from "@/lib/demoTone";
import {
  DEFAULT_PLANET_SETTINGS,
  PLANET_LOOKS,
  chooseDiskSize,
  createLiveSignalState,
  createPlanetRenderer,
  createPlanetSignals,
  normalizePlanetSettings,
  readLiveSignals,
  serializePlanetSettings,
  type PlanetAuraSettings,
} from "@/lib/planetAura";

const canvas = document.getElementById("stage") as HTMLCanvasElement;
const status = document.getElementById("status")!;
const perf = document.getElementById("perf")!;
const fileInput = document.getElementById("file") as HTMLInputElement;

let settings: PlanetAuraSettings = { ...DEFAULT_PLANET_SETTINGS, react: { ...DEFAULT_PLANET_SETTINGS.react } };
let seed = PLANET_LOOKS[0].seed;
let colors: [string, string, string] = [...PLANET_LOOKS[0].colors];
let turn = 0.08;
let pulse = 0;
let playing = false;
let demo: DemoTone | null = null;
let fileStop: (() => void) | null = null;
let analyser: AnalyserNode | null = null;
const renderer = createPlanetRenderer({ seed, colors, finish: settings.surface, diskSize: 256 });
const signals = createPlanetSignals();
const live = createLiveSignalState();
const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;

function fit() {
  const css = Math.min(window.innerWidth - 32, 520);
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(css * dpr);
  canvas.height = Math.round(css * dpr);
  canvas.style.width = `${css}px`;
  canvas.style.height = `${css}px`;
  renderer.canvas.width = canvas.width;
  renderer.canvas.height = canvas.height;
  renderer.setDiskSize(chooseDiskSize(css, dpr, css < 360));
}

function syncButtons() {
  document.querySelectorAll<HTMLButtonElement>("[data-layer]").forEach((btn) => {
    const layer = btn.dataset.layer as keyof PlanetAuraSettings;
    const value = btn.dataset.value;
    btn.setAttribute("aria-pressed", String(settings[layer] === value));
  });
  document.querySelectorAll<HTMLElement>("[data-react]").forEach((group) => {
    const key = group.dataset.react as keyof PlanetAuraSettings["react"];
    group.querySelectorAll<HTMLButtonElement>("button").forEach((btn) => {
      btn.setAttribute("aria-pressed", String(Number(btn.dataset.value) === settings.react[key]));
    });
  });
  document.getElementById("json")!.textContent = serializePlanetSettings(settings);
}

function applyLook(id: string) {
  const look = PLANET_LOOKS.find((item) => item.id === id) ?? PLANET_LOOKS[0];
  seed = look.seed;
  colors = [...look.colors];
  settings = { ...look.settings, react: { ...look.settings.react } };
  renderer.setLook(seed, colors, settings.surface);
  syncButtons();
}

function stopAudio() {
  demo?.stop();
  demo = null;
  fileStop?.();
  fileStop = null;
  analyser = null;
  playing = false;
  status.textContent = "Silent. Play the sample or choose a file that stays on this device.";
}

async function playSample() {
  stopAudio();
  demo = startDemoTone();
  if (!demo) {
    status.textContent = "This browser could not start audio.";
    return;
  }
  analyser = demo.analyser;
  playing = true;
  status.textContent = "Playing the built-in sample. Bass, mids, highs, and hits drive the layers.";
}

async function playFile(file: File) {
  stopAudio();
  const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return;
  const ctx = new Ctx();
  const buffer = await ctx.decodeAudioData(await file.arrayBuffer());
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  const node = ctx.createAnalyser();
  node.fftSize = 2048;
  src.connect(node);
  node.connect(ctx.destination);
  src.start();
  analyser = node;
  playing = true;
  status.textContent = `Playing ${file.name} on this device only. Nothing is uploaded.`;
  fileStop = () => {
    try {
      src.stop();
    } catch {
      /* already stopped */
    }
    void ctx.close();
  };
  src.onended = () => stopAudio();
}

function frame(now: number) {
  if (playing && analyser) readLiveSignals(analyser, live, signals, now);
  else {
    signals.live = false;
    signals.bass = signals.mids = signals.highs = signals.attack = 0;
  }
  if (pulse > 0) pulse *= 0.86;
  renderer.paint({
    time: now / 1000,
    turn,
    pulse,
    signals,
    settings,
    reducedMotion: reduced,
  });
  const ctx = canvas.getContext("2d");
  if (ctx) {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(renderer.canvas, 0, 0);
  }
  perf.textContent = `${renderer.avgFrameMs.toFixed(1)} ms/frame · disk ${renderer.diskSize}px`;
  canvas.dataset.frameMs = renderer.avgFrameMs.toFixed(2);
  if (!reduced) requestAnimationFrame(frame);
}

function bind() {
  document.querySelectorAll<HTMLButtonElement>("[data-look]").forEach((btn) => {
    btn.addEventListener("click", () => applyLook(btn.dataset.look || "sunset"));
  });
  document.querySelectorAll<HTMLButtonElement>("[data-layer]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const layer = btn.dataset.layer as "surface" | "ring" | "glow" | "motion";
      const value = btn.dataset.value!;
      settings = normalizePlanetSettings({ ...settings, [layer]: value });
      if (layer === "surface") renderer.setLook(seed, colors, settings.surface);
      syncButtons();
    });
  });
  const steps = [
    { label: "Off", value: 0 },
    { label: "Subtle", value: 0.35 },
    { label: "Normal", value: 0.7 },
    { label: "Bold", value: 1 },
  ];
  document.querySelectorAll<HTMLElement>("[data-react]").forEach((group) => {
    const key = group.dataset.react as keyof PlanetAuraSettings["react"];
    for (const step of steps) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.dataset.value = String(step.value);
      btn.textContent = step.label;
      btn.addEventListener("click", () => {
        settings = normalizePlanetSettings({
          ...settings,
          react: { ...settings.react, [key]: step.value },
        });
        syncButtons();
      });
      group.appendChild(btn);
    }
  });
  document.getElementById("play")!.addEventListener("click", () => void playSample());
  document.getElementById("stop")!.addEventListener("click", stopAudio);
  fileInput.addEventListener("change", () => {
    const file = fileInput.files?.[0];
    if (file) void playFile(file);
  });

  let drag: { id: number; x: number; y: number; moved: boolean } | null = null;
  canvas.addEventListener("pointerdown", (e) => {
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false };
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener("pointermove", (e) => {
    if (!drag || drag.id !== e.pointerId) return;
    const dx = e.clientX - drag.x;
    const dy = e.clientY - drag.y;
    if (Math.abs(dx) > 3 || Math.abs(dy) > 3) drag.moved = true;
    if (Math.abs(dy) > Math.abs(dx) && Math.abs(dy) > 8) return;
    turn += dx * 0.0045;
    drag.x = e.clientX;
    drag.y = e.clientY;
  });
  const end = (e: PointerEvent) => {
    if (!drag || drag.id !== e.pointerId) return;
    if (!drag.moved) pulse = 1;
    drag = null;
  };
  canvas.addEventListener("pointerup", end);
  canvas.addEventListener("pointercancel", end);
  canvas.addEventListener("keydown", (e) => {
    if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
      e.preventDefault();
      turn += e.key === "ArrowRight" ? 0.08 : -0.08;
    }
    if (e.key === " " || e.key === "Enter") {
      e.preventDefault();
      pulse = 1;
    }
  });
}

fit();
window.addEventListener("resize", fit);
bind();
syncButtons();
status.textContent = "Silent. Play the sample or choose a file that stays on this device.";
if (reduced) {
  renderer.paintStatic(settings);
  const ctx = canvas.getContext("2d")!;
  ctx.drawImage(renderer.canvas, 0, 0, canvas.width, canvas.height);
} else {
  requestAnimationFrame(frame);
}
