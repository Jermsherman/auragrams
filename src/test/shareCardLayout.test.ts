import { describe, expect, it } from "vitest";
import { layoutShareCard, shareCardFits } from "@/lib/shareCardLayout";

const LONG_NOTE =
  "A pale pressure gathers behind the vocal and keeps the room bright without landing on the downbeat, even after the last chorus fades tonight";

describe("artwork share layout", () => {
  it("fits a short title on story and square cards", () => {
    for (const variant of ["story", "square"] as const) {
      const layout = layoutShareCard(variant, {
        trackTitle: "Night Drive",
        artist: "Fixture Artist",
        auraName: "Indigo Drift",
        traits: ["Indigo", "Breathe", "Smooth"],
      });
      expect(shareCardFits(layout)).toBe(true);
      expect(layout.planetTop + layout.planetSize).toBeLessThan(layout.textTop);
    }
  });

  it("fits Pale Sunlit Pressure with three traits and a 140-character note", () => {
    expect(LONG_NOTE.length).toBeGreaterThanOrEqual(140);
    for (const variant of ["story", "square"] as const) {
      const withNote = layoutShareCard(variant, {
        trackTitle: "Pale Sunlit Pressure",
        artist: "The Longform Night Orchestra Featuring Guest Vocalists",
        auraName: "Velvet Afterimage",
        traits: ["Weightless", "Shimmer", "Mist"],
        story: LONG_NOTE.slice(0, 140),
      });
      const withoutNote = layoutShareCard(variant, {
        trackTitle: "Pale Sunlit Pressure",
        artist: "The Longform Night Orchestra Featuring Guest Vocalists",
        auraName: "Velvet Afterimage",
        traits: ["Weightless", "Shimmer", "Mist"],
      });
      expect(shareCardFits(withNote)).toBe(true);
      expect(shareCardFits(withoutNote)).toBe(true);
      expect(withNote.planetSize).toBeLessThanOrEqual(withoutNote.planetSize);
    }
  });
});
