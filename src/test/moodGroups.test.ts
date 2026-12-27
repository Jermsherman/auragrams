import { describe, expect, it } from "vitest";
import { MOODS } from "@/lib/aura";
import {
  GROUPED_MOODS,
  MOOD_GROUPS,
  assertAllMoodsGrouped,
  persistableMoodTags,
  searchMoods,
} from "@/lib/moodGroups";

describe("mood groups", () => {
  it("keeps all 54 words selectable in 7 groups", () => {
    expect(MOODS).toHaveLength(54);
    expect(GROUPED_MOODS).toHaveLength(54);
    expect(MOOD_GROUPS).toHaveLength(7);
    expect(assertAllMoodsGrouped()).toBe(true);
    expect(MOOD_GROUPS.map((g) => g.label)).toEqual([
      "Sound",
      "Closeness",
      "Memory",
      "Lift",
      "Edge",
      "Atmosphere",
      "Light & place",
    ]);
  });

  it("maps familiar searches onto original labels", () => {
    expect(searchMoods("sad")).toEqual(expect.arrayContaining(["Melancholy", "Lonely", "Wistful"]));
    expect(searchMoods("soft")).toEqual(expect.arrayContaining(["Gentle", "Tender", "Velvet"]));
    expect(searchMoods("Warm")).toContain("Warm");
  });

  it("drops candidate metadata from persisted tags", () => {
    expect(persistableMoodTags(["Warm", "reasonCode:warm", "{moodId:Dark}"])).toEqual(["Warm"]);
  });
});
