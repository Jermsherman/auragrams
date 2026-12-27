import { describe, expect, it } from "vitest";
import {
  addManualMood,
  cacheCandidates,
  continueWithoutMoods,
  emptyShapeAuraState,
  keepAudition,
  moodsForPreview,
  moodsForSubmit,
  nextIdea,
  removeMood,
  setLeadMood,
  startReveal,
  swapMood,
  undoMoods,
} from "@/lib/shapeAuraState";
import type { MoodCandidate } from "@/lib/moodDetect";
import { persistableMoodTags } from "@/lib/moodGroups";
import { generateAura } from "@/lib/aura";
import { generateAuraInputFromTrack } from "@/lib/auraInputs";
import type { Track } from "@/lib/tracks";

const candidates: MoodCandidate[] = [
  { moodId: "Warm", reasonCode: "warm.low_mids_soft_highs", startSec: 0, endSec: 6, support: 0.6, detectorVersion: "shape-aura-v1" },
  { moodId: "Dark", reasonCode: "dark.bass_muted_highs", startSec: 8, endSec: 14, support: 0.4, detectorVersion: "shape-aura-v1" },
  { moodId: "Gentle", reasonCode: "gentle.few_attacks_smooth", startSec: 16, endSec: 22, support: 0.3, detectorVersion: "shape-aura-v1" },
];

describe("shape aura selection", () => {
  it("starts with zero automatic picks", () => {
    const state = emptyShapeAuraState();
    expect(state.acceptedMoods).toEqual([]);
    expect(state.currentAudition).toBeNull();
    expect(moodsForSubmit(state)).toEqual([]);
  });

  it("reopening Reveal returns the same cached ideas", () => {
    let state = cacheCandidates(emptyShapeAuraState(), candidates);
    const first = startReveal(state);
    state = { ...first, currentAudition: null };
    const second = startReveal(state);
    expect(second.candidates).toEqual(first.candidates);
    expect(second.candidates.map((c) => c.moodId)).toEqual(["Warm", "Dark", "Gentle"]);
  });

  it("previewing never writes a choice or reaches submit", () => {
    let state = startReveal(cacheCandidates(emptyShapeAuraState(), candidates));
    expect(state.currentAudition?.moodId).toBe("Warm");
    expect(moodsForPreview(state, true)).toEqual(["Warm"]);
    expect(moodsForSubmit(state)).toEqual([]);
    expect(state.acceptedMoods).toEqual([]);
  });

  it("Keep adds exactly one word; skip all leaves an empty mix", () => {
    let state = startReveal(cacheCandidates(emptyShapeAuraState(), candidates));
    state = keepAudition(state);
    expect(state.acceptedMoods).toEqual(["Warm"]);
    state = nextIdea(state);
    state = nextIdea(state);
    expect(moodsForSubmit(state)).toEqual(["Warm"]);
    state = continueWithoutMoods(emptyShapeAuraState());
    expect(moodsForSubmit(state)).toEqual([]);
  });

  it("manual choice, undo, lead reorder, and swap at 4", () => {
    let state = emptyShapeAuraState();
    state = addManualMood(state, "Tender");
    state = addManualMood(state, "Dark");
    state = addManualMood(state, "Hypnotic");
    state = addManualMood(state, "Velvet");
    expect(state.acceptedMoods).toEqual(["Tender", "Dark", "Hypnotic", "Velvet"]);
    const blocked = addManualMood(state, "Electric");
    expect(blocked.acceptedMoods).toHaveLength(4);
    state = swapMood(state, "Dark", "Electric");
    expect(state.acceptedMoods).toEqual(["Tender", "Electric", "Hypnotic", "Velvet"]);
    state = setLeadMood(state, "Velvet");
    expect(state.acceptedMoods[0]).toBe("Velvet");
    state = undoMoods(state);
    expect(state.acceptedMoods[0]).toBe("Tender");
    state = removeMood(state, "Electric");
    expect(state.acceptedMoods).not.toContain("Electric");
  });

  it("submit during audition persists only accepted moods", () => {
    let state = startReveal(cacheCandidates(emptyShapeAuraState(), candidates));
    state = keepAudition(state);
    state = startReveal(state);
    expect(state.currentAudition).not.toBeNull();
    expect(persistableMoodTags(moodsForSubmit(state))).toEqual(["Warm"]);
    expect(persistableMoodTags(moodsForPreview(state, true))).not.toEqual(moodsForSubmit(state));
  });

  it("reload and edit keep the same ordered moods and audio identity inputs", () => {
    const track = {
      id: "aura-1",
      title: "Song",
      artist: "Artist",
      artistHandle: "artist",
      seed: 12,
      createdAt: 1,
      moods: ["Gentle", "Warm"],
      palette: "warm",
      auraName: "Kept Name",
      energy: 40,
      description: "",
      audioIdentity: { v: 1, signature: "0123456789abcdef", serial: "#000001", seed: 12, durationSec: 20, bpm: 96, bpmConfidence: 0.8, levels: [], liftAtSec: null },
      keyConfidence: 0.4,
      detectedKey: "A minor",
      densityScore: 0.44,
    } as Track;
    const input = generateAuraInputFromTrack(track);
    expect(input.moods).toEqual(["Gentle", "Warm"]);
    expect(input.signature).toBe("0123456789abcdef");
    expect(input.bpm).toBe(96);
    expect(input.keyConfidence).toBe(0.4);
    expect(input.densityScore).toBe(0.44);
    const a = generateAura(input);
    const b = generateAura(generateAuraInputFromTrack(track));
    expect(b.colors).toEqual(a.colors);
    expect(b.palette).toBe(a.palette);
  });

  it("empty mix uses a neutral treatment without a Warm label", () => {
    const aura = generateAura({
      id: "x",
      title: "t",
      artist: "a",
      moods: [],
      signature: "0123456789abcdef",
      sound: { bass: 0.4, mid: 0.4, treble: 0.2, brightness: 0.4 },
    });
    expect(aura.palette).toBe("neutral");
    expect(aura.description.toLowerCase()).not.toMatch(/\bwarm\b/);
  });

  it("legacy Chill and Night Drive survive persistable tags", () => {
    expect(persistableMoodTags(["Chill", "Night Drive"])).toEqual(["Chill", "Night Drive"]);
  });
});
