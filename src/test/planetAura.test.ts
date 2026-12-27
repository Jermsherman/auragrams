import { describe, expect, it } from "vitest";
import {
  DEFAULT_PLANET_SETTINGS,
  PLANET_LOOKS,
  applyReactions,
  buildSurfaceTexture,
  createPlanetSignals,
  idleWaveform,
  normalizePlanetSettings,
  serializePlanetSettings,
  textureFingerprint,
  waveformFromTimeDomain,
} from "@/lib/planetAura";

describe("planet Aura settings", () => {
  it("round-trips a small serializable layer object", () => {
    const json = serializePlanetSettings(PLANET_LOOKS[1].settings);
    const parsed = normalizePlanetSettings(JSON.parse(json));
    expect(parsed).toEqual(PLANET_LOOKS[1].settings);
    expect(json.length).toBeLessThan(480);
  });

  it("falls back to curated defaults for unknown finishes", () => {
    const next = normalizePlanetSettings({ surface: "crystal", ring: "halo", react: { bass: 4 } });
    expect(next.surface).toBe(DEFAULT_PLANET_SETTINGS.surface);
    expect(next.ring).toBe(DEFAULT_PLANET_SETTINGS.ring);
    expect(next.react.bass).toBe(1);
  });
});

describe("planet Aura surface", () => {
  it("seeds a stable texture and changes with finish", () => {
    const colors: [string, string, string] = ["#ffc37c", "#fb507d", "#7436b9"];
    const a = buildSurfaceTexture(41, colors, "marbled");
    const b = buildSurfaceTexture(41, colors, "marbled");
    const glassy = buildSurfaceTexture(41, colors, "glassy");
    const other = buildSurfaceTexture(99, colors, "marbled");
    expect(textureFingerprint(a)).toBe(textureFingerprint(b));
    expect(textureFingerprint(a)).not.toBe(textureFingerprint(glassy));
    expect(textureFingerprint(a)).not.toBe(textureFingerprint(other));
  });

  it("keeps the original texture when new tune fields are absent", () => {
    const colors: [string, string, string] = ["#ffc37c", "#fb507d", "#7436b9"];
    const plain = buildSurfaceTexture(41, colors, "marbled");
    const defaults = buildSurfaceTexture(41, colors, "marbled", { scale: 1, contrast: 1, shift: 0 });
    const scaled = buildSurfaceTexture(41, colors, "marbled", { scale: 1.6, contrast: 1, shift: 0 });
    const shifted = buildSurfaceTexture(41, colors, "marbled", { scale: 1, contrast: 1, shift: 3 });
    expect(textureFingerprint(plain)).toBe(textureFingerprint(defaults));
    expect(textureFingerprint(plain)).not.toBe(textureFingerprint(scaled));
    expect(textureFingerprint(plain)).not.toBe(textureFingerprint(shifted));
  });
});

describe("planet Aura signals", () => {
  it("maps waveform amplitude and can turn reactions off", () => {
    const wave = new Uint8Array(32);
    wave.fill(128);
    wave[0] = 255;
    const out = new Float32Array(8);
    waveformFromTimeDomain(wave, out);
    expect(Math.max(...out)).toBeGreaterThan(0.55);
    expect(Math.max(...out) - Math.min(...out)).toBeGreaterThan(0.08);

    const tone = new Uint8Array(64);
    for (let i = 0; i < tone.length; i++) tone[i] = 128 + Math.round(Math.sin((i / tone.length) * Math.PI * 4) * 90);
    const traced = new Float32Array(16);
    waveformFromTimeDomain(tone, traced);
    expect(Math.max(...traced) - Math.min(...traced)).toBeGreaterThan(0.2);

    const signals = createPlanetSignals();
    signals.bass = 0.8;
    signals.mids = 0.5;
    signals.highs = 0.4;
    signals.attack = 0.7;
    signals.live = true;
    const muted = applyReactions(signals, { bass: 0, mids: 0, highs: 0, attacks: 0, waveform: 0 });
    expect(muted.bass).toBe(0);
    expect(muted.attack).toBe(0);
    idleWaveform(12, 1.5, signals.waveform);
    expect(Math.max(...signals.waveform) - Math.min(...signals.waveform)).toBeGreaterThan(0.25);
  });
});
