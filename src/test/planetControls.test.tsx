/** @vitest-environment jsdom */
import "./setup";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { LookChoice } from "@/components/LookChoice";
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
    expect(screen.getByTestId("colors-section")).not.toHaveAttribute("open");
    expect(screen.getByTestId("finish-section")).not.toHaveAttribute("open");
    expect(screen.getByTestId("reactivity-section")).not.toHaveAttribute("open");
    expect(screen.getByTestId("reset-planet")).toBeTruthy();
    expect(screen.getByTestId("reshuffle-texture")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Marbled" })).toBeTruthy();
    expect(screen.getByText("Waveform")).toBeTruthy();
  });

  it("lets the artist switch Orb and Planet without losing the other look", () => {
    function Harness() {
      const [look, setLook] = useState<"orb" | "planet">("planet");
      return <LookChoice value={look} onChange={setLook} />;
    }
    render(<Harness />);
    expect(screen.getByTestId("look-planet")).toHaveAttribute("aria-checked", "true");
    fireEvent.click(screen.getByTestId("look-orb"));
    expect(screen.getByTestId("look-orb")).toHaveAttribute("aria-checked", "true");
    expect(screen.getByTestId("look-planet")).toHaveAttribute("aria-checked", "false");
    fireEvent.click(screen.getByTestId("look-planet"));
    expect(screen.getByTestId("look-planet")).toHaveAttribute("aria-checked", "true");
  });

  it("restores the highlighted quick look after Undo", () => {
    function Harness() {
      const [settings, setSettings] = useState(DEFAULT_PLANET_SETTINGS);
      const [lookId, setLookId] = useState<string | null>(null);
      const [history, setHistory] = useState<{ settings: typeof settings; lookId: string | null }[]>([]);
      return (
        <div>
          <PlanetStyleControls
            settings={settings}
            lookId={lookId}
            onLook={(id, next) => {
              setHistory((prev) => [...prev, { settings, lookId }]);
              setLookId(id);
              setSettings(next);
            }}
            onChange={(next) => {
              setHistory((prev) => [...prev, { settings, lookId }]);
              setLookId(null);
              setSettings(next);
            }}
          />
          {history.length > 0 && (
            <button
              type="button"
              onClick={() => {
                const prev = history[history.length - 1];
                setHistory((stack) => stack.slice(0, -1));
                if (!prev) return;
                setSettings(prev.settings);
                setLookId(prev.lookId);
              }}
            >
              Undo look
            </button>
          )}
        </div>
      );
    }
    render(<Harness />);
    fireEvent.click(screen.getByTestId("look-sunset"));
    fireEvent.click(screen.getByTestId("look-glacier"));
    expect(screen.getByTestId("look-glacier").className).toMatch(/border-foreground/);
    fireEvent.click(screen.getByRole("button", { name: "Undo look" }));
    expect(screen.getByTestId("look-sunset").className).toMatch(/border-foreground/);
    expect(screen.getByTestId("look-glacier").className).not.toMatch(/border-foreground\/40/);
  });

  it("hides a repeated sample title", () => {
    const [featured] = sampleSavedAuras({});
    expect(featured?.auraName).toBe("Midnight Drive");
    expect(featured?.trackTitle).toBe("Midnight Drive");
    expect(distinctAuraLabel(featured?.auraName, featured?.trackTitle ?? "")).toBeNull();
    expect(distinctAuraLabel("Indigo Drift", "Fixture Night")).toBe("Indigo Drift");
  });
});
