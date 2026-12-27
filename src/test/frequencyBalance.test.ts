import { describe, expect, it } from "vitest";
import { analyzeBuffer } from "@/lib/audioFeatures";
import { frequencyBalanceLabel } from "@/lib/songResultLayers";

function toneBuffer(opts: {
  durationSec: number;
  sampleRate?: number;
  fill: (t: number, i: number) => number;
}): AudioBuffer {
  const sampleRate = opts.sampleRate ?? 44100;
  const length = Math.floor(opts.durationSec * sampleRate);
  const mono = new Float32Array(length);
  for (let i = 0; i < length; i++) mono[i] = opts.fill(i / sampleRate, i);
  return {
    sampleRate,
    length,
    duration: opts.durationSec,
    numberOfChannels: 1,
    getChannelData: () => mono,
  } as unknown as AudioBuffer;
}

describe("frequency balance across the full recording", () => {
  it("keeps Low end leads when only the middle second of a 20s low tone is high", () => {
    const audio = toneBuffer({
      durationSec: 20,
      fill: (t) => {
        const hz = t >= 9.5 && t < 10.5 ? 6000 : 80;
        return Math.sin(2 * Math.PI * hz * t) * 0.6;
      },
    });
    const features = analyzeBuffer(audio, { tempo: null });
    expect(features.frequencyBalanceRepresentative).toBe(true);
    expect(
      frequencyBalanceLabel({
        bass: features.bands.bass,
        mid: features.bands.mid,
        treble: features.bands.treble,
        brightness: features.brightness,
      }),
    ).toBe("Low end leads");
  });

  it("omits the mix label when the reading is silent or too short", () => {
    const silent = toneBuffer({
      durationSec: 20,
      fill: () => 0,
    });
    const silentFeatures = analyzeBuffer(silent, { tempo: null });
    expect(silentFeatures.frequencyBalanceRepresentative).toBe(false);

    const short = toneBuffer({
      durationSec: 0.4,
      fill: (t) => Math.sin(2 * Math.PI * 80 * t) * 0.6,
    });
    const shortFeatures = analyzeBuffer(short, { tempo: null });
    expect(shortFeatures.frequencyBalanceRepresentative).toBe(false);
  });
});
