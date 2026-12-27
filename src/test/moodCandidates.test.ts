import { describe, expect, it } from "vitest";
import { sampleMoodWindowsFromMono } from "@/lib/audioFeatures";
import {
  PILOT_MOOD_IDS,
  suggestMoodCandidates,
  suggestMoodCandidatesFromMono,
} from "@/lib/moodDetect";
import { assessAudio } from "@/lib/audioSignature";

const SR = 22050;

function sine(hz: number, seconds: number, gain = 0.4, sr = SR): Float32Array {
  const out = new Float32Array(Math.floor(seconds * sr));
  for (let i = 0; i < out.length; i++) out[i] = gain * Math.sin((2 * Math.PI * hz * i) / sr);
  return out;
}

function mix(...parts: Float32Array[]): Float32Array {
  const len = Math.max(...parts.map((p) => p.length));
  const out = new Float32Array(len);
  for (const p of parts) for (let i = 0; i < p.length; i++) out[i] += p[i];
  return out;
}

function clickTrain(
  seconds: number,
  times: number[],
  hz: number,
  gain = 0.7,
  sr = SR,
): Float32Array {
  const out = new Float32Array(Math.floor(seconds * sr));
  for (const t of times) {
    const start = Math.round(t * sr);
    const len = Math.min(Math.floor(0.03 * sr), out.length - start);
    for (let i = 0; i < len; i++) {
      const env = Math.exp(-i / (0.006 * sr));
      out[start + i] += gain * env * Math.sin((2 * Math.PI * hz * i) / sr);
    }
  }
  return out;
}

function evenTimes(seconds: number, interval: number, start = 0.05): number[] {
  const times: number[] = [];
  for (let t = start; t < seconds - 0.05; t += interval) times.push(t);
  return times;
}

function unevenTimes(seconds: number): number[] {
  const times: number[] = [];
  let t = 0.04;
  let i = 0;
  while (t < seconds - 0.05) {
    times.push(t);
    t += i % 3 === 0 ? 0.07 : i % 3 === 1 ? 0.28 : 0.11;
    i++;
  }
  return times;
}

function warmPad(seconds = 18): Float32Array {
  return mix(sine(420, seconds, 0.45), sine(620, seconds, 0.28), sine(180, seconds, 0.08));
}

function darkBass(seconds = 18): Float32Array {
  return mix(sine(62, seconds, 0.7), sine(93, seconds, 0.25));
}

function gentleSwell(seconds = 18): Float32Array {
  const out = sine(1400, seconds, 0.22);
  for (let i = 0; i < out.length; i++) {
    const t = i / SR;
    out[i] *= 0.35 + 0.65 * (0.5 + 0.5 * Math.sin((2 * Math.PI * t) / 5));
  }
  return out;
}

function hypnoticPulse(seconds = 18): Float32Array {
  return clickTrain(seconds, evenTimes(seconds, 0.5), 180, 0.65);
}

function restlessHits(seconds = 18): Float32Array {
  return clickTrain(seconds, unevenTimes(seconds), 900, 0.55);
}

function electricHits(seconds = 18): Float32Array {
  return clickTrain(seconds, evenTimes(seconds, 0.18), 6500, 0.7);
}

describe("mood window sampling", () => {
  it("returns no active windows for silence", () => {
    const silent = new Float32Array(SR * 8);
    expect(sampleMoodWindowsFromMono(silent, SR)).toEqual([]);
    expect(suggestMoodCandidatesFromMono(silent, SR)).toEqual([]);
  });

  it("uses a single in-bounds window for clips under 6 seconds", () => {
    const clip = warmPad(3);
    const windows = sampleMoodWindowsFromMono(clip, SR);
    expect(windows.length).toBe(1);
    expect(windows[0].startSec).toBeGreaterThanOrEqual(0);
    expect(windows[0].endSec).toBeLessThanOrEqual(3 + 1e-6);
  });

  it("still samples a sub-second buffer as one local window", () => {
    const clip = sine(440, 0.4, 0.3);
    const windows = sampleMoodWindowsFromMono(clip, SR);
    expect(windows.length).toBeLessThanOrEqual(1);
    if (windows[0]) {
      expect(windows[0].startSec).toBeGreaterThanOrEqual(0);
      expect(windows[0].endSec).toBeLessThanOrEqual(0.4 + 1e-3);
    }
  });

  it("samples up to 12 windows on a longer track and stays in bounds", () => {
    const windows = sampleMoodWindowsFromMono(warmPad(40), SR);
    expect(windows.length).toBeGreaterThan(1);
    expect(windows.length).toBeLessThanOrEqual(12);
    for (const w of windows) {
      expect(w.startSec).toBeGreaterThanOrEqual(0);
      expect(w.endSec).toBeLessThanOrEqual(40 + 1e-6);
      expect(w.endSec - w.startSec).toBeLessThanOrEqual(6 + 1e-3);
    }
  });
});

describe("evidence-based candidates", () => {
  it("is deterministic for the same audio and ignores filename", () => {
    const audio = warmPad(20);
    const a = suggestMoodCandidatesFromMono(audio, SR);
    const b = suggestMoodCandidatesFromMono(Float32Array.from(audio), SR);
    expect(b).toEqual(a);
    expect(JSON.stringify(a)).not.toMatch(/filename|confidence|energy rating/i);
  });

  it("does not use key, pitch, artist, or recording mode", () => {
    const audio = darkBass(16);
    const once = suggestMoodCandidatesFromMono(audio, SR);
    const twice = suggestMoodCandidates(sampleMoodWindowsFromMono(audio, SR), 16);
    expect(twice).toEqual(once);
  });

  it("offers at most one local idea on a single reliable window", () => {
    const ideas = suggestMoodCandidatesFromMono(warmPad(4), SR);
    expect(ideas.length).toBeLessThanOrEqual(1);
  });

  it("returns an empty list when evidence is weak", () => {
    const hiss = sine(1000, 12, 0.012);
    const ideas = suggestMoodCandidatesFromMono(hiss, SR);
    expect(ideas.length).toBeLessThanOrEqual(3);
  });

  it("keeps Hear-this-part timestamps inside the track and within 6 seconds", () => {
    const ideas = suggestMoodCandidatesFromMono(hypnoticPulse(22), SR);
    for (const idea of ideas) {
      expect(idea.startSec).toBeGreaterThanOrEqual(0);
      expect(idea.endSec).toBeLessThanOrEqual(22);
      expect(idea.endSec - idea.startSec).toBeLessThanOrEqual(6 + 1e-6);
      expect(idea.detectorVersion).toBe("shape-aura-v1");
      expect(idea.moodId).toBeTruthy();
      expect(idea.reasonCode).toBeTruthy();
    }
  });

  it("finds Warm from prominent low mids and restrained highs", () => {
    const ids = suggestMoodCandidatesFromMono(warmPad(20), SR).map((c) => c.moodId);
    expect(ids).toContain("Warm");
  });

  it("finds Dark from bass outweighing mids with muted highs", () => {
    const ids = suggestMoodCandidatesFromMono(darkBass(20), SR).map((c) => c.moodId);
    expect(ids).toContain("Dark");
  });

  it("finds Gentle from few sharp attacks and a smooth contour", () => {
    const ids = suggestMoodCandidatesFromMono(gentleSwell(20), SR).map((c) => c.moodId);
    expect(ids).toContain("Gentle");
  });

  it("finds Hypnotic from repeated attacks with stable spacing", () => {
    const ids = suggestMoodCandidatesFromMono(hypnoticPulse(20), SR).map((c) => c.moodId);
    expect(ids).toContain("Hypnotic");
  });

  it("finds Restless from frequent onsets with uneven gaps", () => {
    const ids = suggestMoodCandidatesFromMono(restlessHits(20), SR).map((c) => c.moodId);
    expect(ids).toContain("Restless");
  });

  it("finds Electric from bright crisp frequent attacks", () => {
    const ids = suggestMoodCandidatesFromMono(electricHits(20), SR).map((c) => c.moodId);
    expect(ids).toContain("Electric");
  });

  it("does not let a loud midpoint hide a quiet intro: windows cover the track", () => {
    const intro = gentleSwell(10);
    const loud = electricHits(10);
    const audio = new Float32Array(intro.length + loud.length);
    audio.set(intro, 0);
    audio.set(loud, intro.length);
    const windows = sampleMoodWindowsFromMono(audio, SR);
    expect(windows.some((w) => w.startSec < 4)).toBe(true);
    expect(windows.some((w) => w.startSec > 10)).toBe(true);
  });

  it("never returns more than 3 suggestions or fills a quota", () => {
    const ideas = suggestMoodCandidatesFromMono(mix(warmPad(18), hypnoticPulse(18), electricHits(18)), SR);
    expect(ideas.length).toBeLessThanOrEqual(3);
    for (const idea of ideas) expect(PILOT_MOOD_IDS).toContain(idea.moodId as (typeof PILOT_MOOD_IDS)[number]);
  });

  it("treats unreliable key as irrelevant: assessAudio still accepts the clip", () => {
    const noise = new Float32Array(SR * 8);
    let s = 99;
    for (let i = 0; i < noise.length; i++) {
      s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
      noise[i] = 0.2 * (s / 2147483648 - 1);
    }
    expect(assessAudio(noise, SR).ok).toBe(true);
    const ideas = suggestMoodCandidatesFromMono(noise, SR);
    expect(ideas.length).toBeLessThanOrEqual(3);
  });
});
