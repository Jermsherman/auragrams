/** @vitest-environment jsdom */
import "./setup";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { PlanetStyleControls } from "@/components/PlanetStyleControls";
import { DEFAULT_PLANET_SETTINGS } from "@/lib/planetAura";
import { distinctAuraLabel } from "@/components/AuraLinkAuraCard";
import { sampleSavedAuras } from "@/lib/sampleArtistPage";

describe("planet controls and sample titles", () => {
  afterEach(() => cleanup());

  it("keeps quick looks open and Finish and Reactivity collapsed", () => {
    render(
      <PlanetStyleControls settings={DEFAULT_PLANET_SETTINGS} onChange={() => undefined} />,
    );
    expect(screen.getByText("Quick looks")).toBeTruthy();
    expect(screen.getByTestId("finish-section")).not.toHaveAttribute("open");
    expect(screen.getByTestId("reactivity-section")).not.toHaveAttribute("open");
    expect(screen.getByRole("button", { name: "Marbled" })).toBeTruthy();
    expect(screen.getByText("Waveform")).toBeTruthy();
  });

  it("hides a repeated sample title", () => {
    const [featured] = sampleSavedAuras({});
    expect(featured?.auraName).toBe("Midnight Drive");
    expect(featured?.trackTitle).toBe("Midnight Drive");
    expect(distinctAuraLabel(featured?.auraName, featured?.trackTitle ?? "")).toBeNull();
    expect(distinctAuraLabel("Indigo Drift", "Fixture Night")).toBe("Indigo Drift");
  });
});
