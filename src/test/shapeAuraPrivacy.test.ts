import { describe, expect, it } from "vitest";
import { persistableMoodTags } from "@/lib/moodGroups";
import { flags } from "@/lib/featureFlags";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const root = resolve(import.meta.dirname, "../..");

describe("shape aura privacy and phase 1-2 regressions", () => {
  it("defaults the Shape an Aura flag on with a clean boolean", () => {
    expect(flags.enableShapeAura).toBe(true);
  });

  it("never writes candidate metadata into mood tags", () => {
    const tags = persistableMoodTags(["Warm", "Dark"]);
    expect(tags).toEqual(["Warm", "Dark"]);
    expect(JSON.stringify(tags)).not.toMatch(/reasonCode|startSec|support|detectorVersion/);
  });

  it("keeps draft URL suppression and unlisted consent copy", () => {
    const share = readFileSync(resolve(root, "src/components/ShareDialog.tsx"), "utf8");
    const draftTest = readFileSync(resolve(root, "src/test/draftShareUi.test.tsx"), "utf8");
    expect(share).toMatch(/Choose audience|unlisted|draft/i);
    expect(draftTest).toContain("no fan URL");
  });

  it("keeps the AuraLink builder Publish bar above mobile tabs", () => {
    const builder = readFileSync(resolve(root, "src/components/AuraLinkBuilder.tsx"), "utf8");
    const css = readFileSync(resolve(root, "src/styles.css"), "utf8");
    expect(builder).toContain("builder-action-bar");
    expect(css).toContain("bottom: calc(var(--mobile-nav-clearance) + 0.5rem);");
  });
});
