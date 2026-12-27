import { describe, expect, it } from "vitest";
import type { Track } from "@/lib/tracks";
import {
  applyAnalysisPreservingArtwork,
  approvedPublicWords,
  editableStyling,
  recordingMeasurements,
  songViewHasEnergyRating,
} from "@/lib/songResultLayers";

const published: Track = {
  id: "song-1",
  title: "Night Drive",
  artist: "Test Artist",
  artistHandle: "test",
  seed: 12,
  createdAt: 1,
  moods: ["Warm", "Tender"],
  palette: "dreamy",
  auraName: "Violet Hour",
  energy: 0.82,
  description: "",
  hasLocalAudio: true,
  coreShape: "heart",
  paletteName: "Dusk Violet",
  musicalKey: "A minor",
  keyDetected: true,
  keyConfidence: 0.8,
  audioDurationSeconds: 96,
  songNote: "Keep the late-night vocal.",
  soundMeasurements: { bass: 0.46, mid: 0.32, treble: 0.22, brightness: 0.4 },
  audioIdentity: {
    v: 1,
    signature: "abcd1234abcd1234",
    serial: "#000123",
    seed: 12,
    durationSec: 96,
    bpm: 92,
    bpmConfidence: 0.7,
    levels: [10, 20, 30],
    liftAtSec: 40,
  },
  bands: {
    waveform: { enabled: true, color: "auto", intensity: "normal" },
    bass: { enabled: true, color: "auto", intensity: "normal" },
    radar: { enabled: false, color: "auto", intensity: "normal" },
    vocal: { enabled: true, color: "auto", intensity: "normal" },
    vocalShape: "core",
  },
};

describe("post-upload result layers", () => {
  it("keeps recording measurements separate from styling and public words", () => {
    const measurements = recordingMeasurements(published);
    const styling = editableStyling(published);
    const words = approvedPublicWords(published, published.songNote ?? "");

    expect(measurements.tempoBpm).toBe(92);
    expect(measurements.musicalKey).toBe("A minor");
    expect(measurements.durationLabel).toBe("1:36");
    expect(measurements.frequencyBalance).toBe("Low end leads");
    expect(styling.coreLabel).toBe("Heart");
    expect(styling.paletteLabel).toBe("Dusk Violet");
    expect(styling.bandAssignments.join(" ")).toMatch(/Radar rings off/);
    expect(words.moods).toEqual(["Warm", "Tender"]);
    expect(words.artistNote).toBe("Keep the late-night vocal.");
  });

  it("never treats the stored energy value as a displayed rating", () => {
    const blob = JSON.stringify({
      measurements: recordingMeasurements(published),
      styling: editableStyling(published),
      words: approvedPublicWords(published),
    });
    expect(songViewHasEnergyRating(blob)).toBe(false);
    expect(blob).not.toMatch(/energy rating|energy score/i);
    expect(blob).not.toContain("0.82");
  });

  it("preserves published artwork and visual choices when analysis changes", () => {
    const next = applyAnalysisPreservingArtwork(published, {
      audioIdentity: {
        ...published.audioIdentity!,
        bpm: 128,
        durationSec: 100,
      },
      musicalKey: "C major",
      keyConfidence: 0.9,
      keyDetected: true,
      soundMeasurements: { bass: 0.2, mid: 0.2, treble: 0.6 },
      audioDurationSeconds: 100,
    });

    expect(next.audioIdentity?.bpm).toBe(128);
    expect(next.musicalKey).toBe("C major");
    expect(next.coreShape).toBe("heart");
    expect(next.moods).toEqual(["Warm", "Tender"]);
    expect(next.palette).toBe("dreamy");
    expect(next.paletteName).toBe("Dusk Violet");
    expect(next.auraName).toBe("Violet Hour");
    expect(next.songNote).toBe("Keep the late-night vocal.");
    expect(next.bands?.radar.enabled).toBe(false);
    expect(recordingMeasurements(next).tempoBpm).toBe(128);
    expect(editableStyling(next).coreLabel).toBe("Heart");
  });
});
