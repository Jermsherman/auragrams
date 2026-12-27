/** @vitest-environment jsdom */
import "./setup";
import { describe, expect, it, afterEach } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MoodReveal } from "@/components/MoodReveal";
import { emptyShapeAuraState } from "@/lib/shapeAuraState";
import { DEFAULT_BANDS } from "@/lib/auraBands";
import type { MoodCandidate } from "@/lib/moodDetect";
import { MOODS } from "@/lib/aura";
import { MoodPicker } from "@/components/MoodPicker";
import { useState } from "react";
import type { ShapeAuraState } from "@/lib/shapeAuraState";

const candidates: MoodCandidate[] = [
  { moodId: "Warm", reasonCode: "warm.low_mids_soft_highs", startSec: 1.2, endSec: 7.2, support: 0.5, detectorVersion: "shape-aura-v1" },
  { moodId: "Electric", reasonCode: "electric.bright_crisp_attacks", startSec: 10, endSec: 16, support: 0.4, detectorVersion: "shape-aura-v1" },
];

function Harness({ analyzing = false, ideas = candidates }: { analyzing?: boolean; ideas?: MoodCandidate[] }) {
  const [state, setState] = useState<ShapeAuraState>(() => ({
    ...emptyShapeAuraState(),
    candidates: ideas,
  }));
  return (
    <MoodReveal
      audio={null}
      audioUrl={null}
      analyzing={analyzing}
      candidates={ideas}
      state={state}
      onStateChange={setState}
      title="Song"
      artist="Artist"
      features={null}
      audioId={null}
      keyDetection={null}
      pitchCenter={null}
      sourceType="upload"
      colorInfluence={{ mode: "surprise", colors: [], description: "" }}
      bands={DEFAULT_BANDS}
      hasVocals
      seed={12}
    />
  );
}

describe("MoodReveal UI", () => {
  afterEach(() => cleanup());

  it("starts empty with Reveal, Choose my own, and Continue without moods", () => {
    render(<Harness />);
    expect(screen.getByText("Name unrevealed")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Reveal moods" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Choose my own" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Continue without moods" })).toBeTruthy();
    expect(screen.queryByText("Warm")).toBeNull();
  });

  it("lets Choose my own work while listening", async () => {
    const user = userEvent.setup();
    render(<Harness analyzing ideas={[]} />);
    expect(screen.getByText("Listening for details…")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Choose my own" }));
    expect(screen.getByPlaceholderText(/familiar word/i)).toBeTruthy();
  });

  it("auditions a suggestion without auto-selecting it", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByRole("button", { name: "Reveal moods" }));
    expect(screen.getByText("Warm")).toBeTruthy();
    expect(screen.getByText("Low mids come forward and the highs soften.")).toBeTruthy();
    expect(screen.getByText("0:01–0:07")).toBeTruthy();
    expect(screen.getByRole("button", { name: /Hear this part/i })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Keep Warm" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Next idea" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Before" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "With mood" })).toBeTruthy();
  });

  it("shows the empty-evidence prompt when there are no candidates", async () => {
    const user = userEvent.setup();
    render(<Harness ideas={[]} />);
    await user.click(screen.getByRole("button", { name: "Reveal moods" }));
    expect(screen.getByText("What word would you give it?")).toBeTruthy();
  });
});

describe("grouped picker", () => {
  afterEach(() => cleanup());

  it("keeps every original word available", () => {
    render(<MoodPicker value={[]} onChange={() => {}} grouped />);
    for (const mood of MOODS) {
      expect(screen.getByRole("button", { name: mood })).toBeTruthy();
    }
  });
});
