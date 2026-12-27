/** @vitest-environment jsdom */
import "./setup";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { CoreShapeSelector } from "@/components/CoreShapeSelector";
import { AuraShareCard } from "@/components/AuraShareCard";
import type { CoreShape } from "@/lib/coreShape";

vi.mock("@/components/Aurascope", () => ({
  Aurascope: ({ aura }: { aura: { coreShape?: string } }) => (
    <div data-testid="aurascope" data-core-shape={aura.coreShape ?? "sphere"} />
  ),
}));
vi.mock("@/assets/auragram-mark.png", () => ({ default: "mark.png" }));

function Harness({ initial = "heart" as CoreShape }) {
  const [shape, setShape] = useState<CoreShape>(initial);
  return <CoreShapeSelector value={shape} onChange={setShape} keepShape={initial} />;
}

describe("Core selector accessibility", () => {
  afterEach(() => cleanup());

  it("exposes labeled options with 44px targets, selected checkmark, and keyboard selection", async () => {
    const user = userEvent.setup();
    render(<Harness />);

    const sphere = screen.getByTestId("core-shape-sphere");
    const heart = screen.getByTestId("core-shape-heart");

    expect(screen.getByRole("radiogroup", { name: "Core shape" })).toBeTruthy();
    expect(heart.getAttribute("aria-checked")).toBe("true");
    expect(heart.className).toMatch(/min-h-11/);
    expect(sphere.className).toMatch(/min-h-11/);
    expect(heart.className).toMatch(/focus-visible:ring-2/);
    expect(heart.className).toMatch(/motion-reduce:transition-none/);
    expect(screen.queryByTestId("core-shape-cube")).toBeNull();

    await user.click(sphere);
    expect(sphere.getAttribute("aria-checked")).toBe("true");

    sphere.focus();
    await user.keyboard("{ArrowRight}");
    expect(screen.getByTestId("core-shape-heart").getAttribute("aria-checked")).toBe("true");
    screen.getByTestId("core-shape-heart").focus();
    await user.keyboard("{Enter}");
    expect(screen.getByTestId("core-shape-heart").getAttribute("aria-checked")).toBe("true");
  });

  it("hides Heart and Cube when creating a new sphere Aura", () => {
    render(<CoreShapeSelector value="sphere" onChange={() => {}} keepShape="sphere" />);
    expect(screen.queryByTestId("core-shape-selector")).toBeNull();
    expect(screen.queryByTestId("core-shape-heart")).toBeNull();
    expect(screen.queryByTestId("core-shape-cube")).toBeNull();
  });
});

describe("switching Core does not reset audio playback", () => {
  afterEach(() => cleanup());

  it("keeps the same playhead and does not start a second audio element", async () => {
    const user = userEvent.setup();
    const audio = document.createElement("audio");
    audio.src = "blob:preview";
    Object.defineProperty(audio, "currentTime", { writable: true, value: 12.4 });
    const play = vi.fn().mockResolvedValue(undefined);
    audio.play = play;
    document.body.appendChild(audio);
    const starts = document.querySelectorAll("audio").length;

    render(<Harness />);
    await user.click(screen.getByTestId("core-shape-sphere"));
    await user.click(screen.getByTestId("core-shape-heart"));

    expect(audio.currentTime).toBe(12.4);
    expect(play).not.toHaveBeenCalled();
    expect(document.querySelectorAll("audio").length).toBe(starts);
    audio.remove();
  });
});

describe("draft share cards for Heart and Cube", () => {
  afterEach(() => cleanup());

  it.each(["heart", "cube"] as const)("omits the fan song URL for a draft %s Aura", (shape) => {
    const { container } = render(
      <AuraShareCard
        variant="square"
        auraName="Violet Hour"
        trackTitle="Night Drive"
        artist="Test Artist"
        palette="dreamy"
        traits={["warm"]}
        shareUrl="https://auragram.example/aura/aura-draft-1"
        auraStatus="draft"
        coreShape={shape}
      />,
    );
    expect(container.textContent).not.toContain("/aura/");
    expect(container.textContent).toContain("auragram · discover your song's aura");
    expect(container.querySelector("[data-core-shape]")?.getAttribute("data-core-shape")).toBe(shape);
  });

  it("keeps draft visibility when the Core changes", () => {
    const { rerender, container } = render(
      <AuraShareCard
        variant="square"
        auraName="Violet Hour"
        trackTitle="Night Drive"
        artist="Test Artist"
        palette="dreamy"
        traits={["warm"]}
        shareUrl="https://auragram.example/aura/aura-draft-1"
        auraStatus="draft"
        coreShape="sphere"
      />,
    );
    rerender(
      <AuraShareCard
        variant="square"
        auraName="Violet Hour"
        trackTitle="Night Drive"
        artist="Test Artist"
        palette="dreamy"
        traits={["warm"]}
        shareUrl="https://auragram.example/aura/aura-draft-1"
        auraStatus="draft"
        coreShape="cube"
      />,
    );
    expect(container.textContent).not.toContain("/aura/");
    expect(container.querySelector("[data-core-shape]")?.getAttribute("data-core-shape")).toBe("cube");
  });
});
