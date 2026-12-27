import { describe, expect, it } from "vitest";
import { FAQ, MISSION } from "@/lib/faq";

function faqBlob() {
  return [MISSION, ...FAQ.flatMap((section) => section.items.flatMap((item) => [item.q, item.a]))].join("\n");
}

describe("refreshed product copy", () => {
  it("keeps FAQ answers aligned with current song-page language", () => {
    const blob = faqBlob();
    expect(blob).toMatch(/artist note/i);
    expect(blob).toMatch(/Who writes the artist note/);
    expect(blob).not.toMatch(/turned on in the app/i);
    expect(blob).not.toMatch(/including moods and the core shape/i);
    expect(blob).toMatch(/Track details/);
    expect(blob).toMatch(/Aura style/);
    expect(blob).not.toMatch(/vibe note/i);
    expect(blob).not.toMatch(/personality profile/i);
    expect(blob).not.toMatch(/Color Influence lets you/);
    expect(blob).not.toMatch(/grow your Farm/i);
    expect(blob).not.toMatch(/non-static/i);
  });

  it("does not put a numeric energy rating in FAQ answers", () => {
    expect(faqBlob()).not.toMatch(/\b\d{1,3}%\s*energy\b/i);
    expect(faqBlob()).not.toMatch(/energy rating/i);
  });
});
