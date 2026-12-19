import { describe, expect, it } from "vitest";
import {
  assessAudio,
  audioSignature,
  buildAudioIdentity,
  estimateTempo,
  findLift,
  isAudioIdentity,
} from "@/lib/audioSignature";
import { bandBinRanges, bandLevels, binToHz, createAudioMetrics, createMetricsState, updateAudioMetrics } from "@/lib/audioBands";
import { detectKeyFromSamples } from "@/lib/keyDetect";
import { generateAura } from "@/lib/aura";
import { computeAuraTraits } from "@/lib/auraTraits";
import { loopJump, passageAt } from "@/lib/favoritePassage";

const SR = 22050;

/** Kick on every beat: a decaying low sine burst. */
function fourOnTheFloor(bpm: number, seconds: number, gain = 0.8, sr = SR): Float32Array {
  const out = new Float32Array(Math.floor(seconds * sr));
  const beat = (60 / bpm) * sr;
  for (let b = 0; b * beat < out.length; b++) {
    const start = Math.round(b * beat);
    const len = Math.min(Math.floor(0.18 * sr), out.length - start);
    for (let i = 0; i < len; i++) {
      const t = i / sr;
      out[start + i] += gain * Math.exp(-t * 28) * Math.sin(2 * Math.PI * 58 * t);
    }
  }
  return out;
}

function sine(hz: number, seconds: number, gain = 0.5, sr = SR): Float32Array {
  const out = new Float32Array(Math.floor(seconds * sr));
  for (let i = 0; i < out.length; i++) out[i] = gain * Math.sin((2 * Math.PI * hz * i) / sr);
  return out;
}

function noise(seconds: number, gain = 0.5, sr = SR): Float32Array {
  const out = new Float32Array(Math.floor(seconds * sr));
  let s = 12345;
  for (let i = 0; i < out.length; i++) {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    out[i] = gain * (s / 2147483648 - 1);
  }
  return out;
}

const rms = (x: Float32Array) => Math.sqrt(x.reduce((a, v) => a + v * v, 0) / x.length);

describe("repeat uploads", () => {
  const song = fourOnTheFloor(120, 20);

  it("the same audio gives the same identity every time", () => {
    const a = buildAudioIdentity(song, SR);
    const b = buildAudioIdentity(Float32Array.from(song), SR);
    expect(b).toEqual(a);
    expect(a.signature).toMatch(/^[0-9a-f]{16}$/);
    expect(a.serial).toMatch(/^#\d{6}$/);
  });

  it("different audio gives a different signature", () => {
    expect(audioSignature(fourOnTheFloor(96, 20), SR)).not.toBe(audioSignature(song, SR));
  });

  it("name, colours, palette and serial ignore filename, artist and storage id", () => {
    const id = buildAudioIdentity(song, SR);
    const base = { moods: ["Energetic"], signature: id.signature, bpm: id.bpm, energyOverride: 70 };
    const first = generateAura({ ...base, id: "row-1", title: "final_mix_v3.wav", artist: "A" });
    const again = generateAura({ ...base, id: "row-2", title: "Renamed", artist: "Someone Else" });
    expect(again.auraName).toBe(first.auraName);
    expect(again.colors).toEqual(first.colors);
    expect(again.paletteName).toBe(first.paletteName);
    const serial = (rowId: string) => computeAuraTraits({ id: rowId, palette: first.palette, audioIdentity: id }).serial;
    expect(serial("row-1")).toBe(id.serial);
    expect(serial("row-2")).toBe(id.serial);
  });

  it("never invents a key for audio whose key is uncertain", () => {
    const withSig = { id: "x", title: "t", artist: "a", moods: [], signature: "0123456789abcdef" };
    expect(generateAura(withSig).musicalKey).toBe("Unknown");
    const unsure = generateAura({ ...withSig, detectedKey: "E minor", keyConfidence: 0.05 });
    expect(unsure.musicalKey).toBe("Unknown");
    expect(unsure.keyDetected).toBe(false);
    const sure = generateAura({ ...withSig, detectedKey: "E minor", keyConfidence: 0.6 });
    expect(sure.musicalKey).toBe("E minor");
  });

  it("reads no key from noise, drums or a drone, and C from a C major chord", () => {
    expect(detectKeyFromSamples(noise(8), SR)).toBeNull();
    expect(detectKeyFromSamples(fourOnTheFloor(120, 20), SR)).toBeNull();
    expect(detectKeyFromSamples(sine(220, 8), SR)).toBeNull();
    const chord = sine(261.63, 8, 0.3);
    const e = sine(329.63, 8, 0.3);
    const g = sine(392.0, 8, 0.3);
    for (let i = 0; i < chord.length; i++) chord[i] += e[i] + g[i];
    expect(detectKeyFromSamples(chord, SR)?.tonic).toBe("C");
  });
});

describe("silence", () => {
  it("rejects a silent file and a clip under a second", () => {
    expect(assessAudio(new Float32Array(SR * 5), SR)).toMatchObject({ ok: false, reason: "silent" });
    expect(assessAudio(sine(440, 5, 0.0005), SR)).toMatchObject({ ok: false, reason: "silent" });
    expect(assessAudio(sine(440, 0.4), SR)).toMatchObject({ ok: false, reason: "too-short" });
  });

  it("accepts real sound, including a quiet master", () => {
    expect(assessAudio(sine(440, 5, 0.02), SR)).toEqual({ ok: true });
  });

  it("live metrics fall back to exactly zero when the sound stops", () => {
    const ranges = bandBinRanges(44100, 1024);
    const m = createAudioMetrics();
    const state = createMetricsState();
    const loudWave = Uint8Array.from({ length: 2048 }, (_, i) => (i % 2 ? 230 : 26));
    const loudFreq = new Uint8Array(1024).fill(200);
    for (let i = 0; i < 20; i++) updateAudioMetrics(m, loudWave, loudFreq, ranges, state);
    expect(m.bass).toBeGreaterThan(0.5);
    expect(m.volume).toBeGreaterThan(0.5);
    const quietWave = new Uint8Array(2048).fill(128);
    const quietFreq = new Uint8Array(1024);
    for (let i = 0; i < 240; i++) updateAudioMetrics(m, quietWave, quietFreq, ranges, state);
    expect([m.volume, m.bass, m.mid, m.treble, m.transient, m.peak]).toEqual([0, 0, 0, 0, 0, 0]);
  });
});

describe("Hz bands", () => {
  it.each([44100, 48000, 96000])("bass is 20-200 Hz, mids to 4 kHz, highs above at %i Hz", (sr) => {
    const bins = 1024;
    const r = bandBinRanges(sr, bins);
    const hz = (bin: number) => binToHz(bin, sr, bins);
    const width = sr / 2 / bins;
    expect(hz(r.bass.lo)).toBeGreaterThanOrEqual(20);
    expect(hz(r.bass.hi)).toBeGreaterThanOrEqual(200);
    expect(hz(r.bass.hi)).toBeLessThan(200 + width);
    expect(r.mid.lo).toBe(r.bass.hi);
    expect(hz(r.mid.hi)).toBeGreaterThanOrEqual(4000);
    expect(hz(r.mid.hi)).toBeLessThan(4000 + width);
    expect(r.high).toEqual({ lo: r.mid.hi, hi: bins });
  });

  it("a tone lands in the band its frequency belongs to at any sample rate", () => {
    for (const sr of [44100, 48000]) {
      const bins = 1024;
      const r = bandBinRanges(sr, bins);
      const tone = (hz: number) => {
        const f = new Uint8Array(bins);
        f[Math.round((hz / (sr / 2)) * bins)] = 255;
        return bandLevels(f, r);
      };
      const kick = tone(60);
      expect(kick.bass).toBeGreaterThan(0);
      expect([kick.mid, kick.high]).toEqual([0, 0]);
      const voice = tone(1000);
      expect(voice.mid).toBeGreaterThan(0);
      expect([voice.bass, voice.high]).toEqual([0, 0]);
      const hat = tone(9000);
      expect(hat.high).toBeGreaterThan(0);
      expect([hat.bass, hat.mid]).toEqual([0, 0]);
    }
  });

  it("reports no highs when the sample rate cannot carry them", () => {
    const r = bandBinRanges(8000, 512);
    expect(bandLevels(new Uint8Array(512).fill(255), r).high).toBe(0);
  });
});

describe("tempo vs gain", () => {
  it("reads 120 BPM from a four-on-the-floor kick", () => {
    const t = estimateTempo(fourOnTheFloor(120, 20), SR);
    expect(t?.reliable).toBe(true);
    expect(Math.round(t!.bpm)).toBe(120);
  });

  it("reads the same tempo when the same track is ten times quieter", () => {
    const loud = fourOnTheFloor(120, 20, 0.8);
    const quiet = fourOnTheFloor(120, 20, 0.08);
    expect(rms(loud)).toBeGreaterThan(rms(quiet) * 9);
    expect(estimateTempo(quiet, SR)!.bpm).toBeCloseTo(estimateTempo(loud, SR)!.bpm, 3);
  });

  it("follows the beat, not the loudness", () => {
    expect(Math.round(estimateTempo(fourOnTheFloor(90, 24, 0.9), SR)!.bpm)).toBe(90);
    expect(Math.round(estimateTempo(fourOnTheFloor(140, 24, 0.2), SR)!.bpm)).toBe(140);
  });

  it("gives no tempo for sound without a beat", () => {
    const tone = estimateTempo(sine(220, 20), SR);
    expect(tone?.reliable ?? false).toBe(false);
    const hiss = estimateTempo(noise(20), SR);
    expect(hiss?.reliable ?? false).toBe(false);
    expect(buildAudioIdentity(noise(20), SR).bpm).toBeNull();
  });
});

describe("persistence", () => {
  it("an identity survives a JSON round trip unchanged", () => {
    const id = buildAudioIdentity(fourOnTheFloor(120, 20), SR);
    const back: unknown = JSON.parse(JSON.stringify({ extra: { audioIdentity: id } })).extra.audioIdentity;
    expect(isAudioIdentity(back)).toBe(true);
    expect(back).toEqual(id);
  });

  it("rejects malformed stored identities", () => {
    expect(isAudioIdentity(null)).toBe(false);
    expect(isAudioIdentity({ v: 1, signature: "nope" })).toBe(false);
    expect(isAudioIdentity({ v: 2, signature: "0123456789abcdef", seed: 1, durationSec: 1, bpm: null, levels: [], liftAtSec: null })).toBe(false);
  });

  it("finds the moment a song lifts, and none in an even song", () => {
    const quiet = new Array(120).fill(60);
    const loud = new Array(120).fill(230);
    expect(findLift([...quiet, ...loud], 180)).toBeCloseTo(90, 0);
    expect(findLift(new Array(240).fill(200), 180)).toBeNull();
    expect(findLift([...quiet, ...loud], 20)).toBeNull();
  });
});

describe("favourite passage", () => {
  it("pins 15 seconds from the playhead", () => {
    expect(passageAt(42, 200)).toEqual({ start: 42, end: 57 });
  });

  it("fits inside the end of the track and inside shorter tracks", () => {
    expect(passageAt(195, 200)).toEqual({ start: 185, end: 200 });
    expect(passageAt(3, 8)).toEqual({ start: 0, end: 8 });
    expect(passageAt(0, 0)).toBeNull();
  });

  it("loops back at the end of the passage only", () => {
    const p = { start: 42, end: 57 };
    expect(loopJump(50, p)).toBeNull();
    expect(loopJump(57.01, p)).toBe(42);
    expect(loopJump(120, p)).toBeNull();
  });
});
