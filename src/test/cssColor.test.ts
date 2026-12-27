import { describe, expect, it } from "vitest";
import { hexChannels, parseCssColor } from "@/lib/cssColor";
import { vividPlanetPalette } from "@/lib/visualStyle";
import { buildSurfaceTexture, textureFingerprint } from "@/lib/planetAura";

describe("css color fallback", () => {
  it("parses hex, rgb, and oklch and rejects malformed values", () => {
    expect(parseCssColor("#E5DEF7")).toBe("#e5def7");
    expect(parseCssColor("rgb(229, 222, 247)")).toBe("#e5def7");
    expect(parseCssColor("oklch(0.92 0.04 270)")).toMatch(/^#[0-9a-f]{6}$/);
    expect(parseCssColor("not-a-color")).toBeUndefined();
    expect(parseCssColor("oklch(nope)")).toBeUndefined();
    expect(hexChannels("oklch(0.84 0.1 285)").every((n) => Number.isFinite(n))).toBe(true);
  });

  it("renders a planet palette when track colors are missing or OKLCH", () => {
    const missing = vividPlanetPalette(undefined, 19);
    expect(missing.every((c) => /^#[0-9a-f]{6}$/.test(c))).toBe(true);
    const oklch = vividPlanetPalette(
      {
        primary: "oklch(0.92 0.04 270)",
        secondary: "oklch(0.84 0.1 285)",
        accent: "oklch(0.78 0.12 250)",
      },
      19,
    );
    expect(oklch.join("")).not.toMatch(/NaN/i);
    expect(oklch.every((c) => /^#[0-9a-f]{6}$/.test(c))).toBe(true);
    const malformed = vividPlanetPalette(
      { primary: "nope", secondary: "#gg0000", accent: "" },
      19,
    );
    expect(malformed.every((c) => /^#[0-9a-f]{6}$/.test(c))).toBe(true);
    const valid = vividPlanetPalette(
      { primary: "#ffc37c", secondary: "#fb507d", accent: "#7436b9" },
      19,
    );
    expect(valid[0].toLowerCase()).toBe("#ffc37c");
  });

  it("builds a texture from converted OKLCH colors without NaN channels", () => {
    const colors = vividPlanetPalette(
      {
        primary: "oklch(0.92 0.04 270)",
        secondary: "oklch(0.84 0.1 285)",
        accent: "oklch(0.78 0.12 250)",
      },
      19,
    );
    const pixels = buildSurfaceTexture(19, colors, "marbled");
    expect(pixels.every((n) => Number.isFinite(n))).toBe(true);
    expect(textureFingerprint(pixels)).toBeGreaterThan(0);
  });
});
