import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const root = resolve(import.meta.dirname, "../..");
const builder = readFileSync(resolve(root, "src/components/AuraLinkBuilder.tsx"), "utf8");
const css = readFileSync(resolve(root, "src/styles.css"), "utf8");

describe("AuraLink builder mobile action bar", () => {
  it("keeps Publish on a sticky bar offset above the mobile tab bar", () => {
    expect(builder).toContain("builder-action-bar");
    expect(builder).toContain("Publish AuraLink");
    expect(builder).not.toContain("sticky bottom-3");
    expect(css).toContain(".builder-action-bar { bottom: 0.75rem; }");
    expect(css).toContain("bottom: calc(var(--mobile-nav-clearance) + 0.5rem);");
    expect(css).toContain("--mobile-nav-clearance: calc(5.75rem + env(safe-area-inset-bottom));");
  });

  it("adds builder scroll padding so the last fields clear the tab bar", () => {
    expect(builder).toContain("builder-main-pad");
    expect(builder).toContain("builder-form-pad");
    expect(css).toContain("padding-bottom: calc(var(--mobile-nav-clearance) + 5.5rem);");
  });

  it("keeps Preview as fan on the public AuraLink renderer", () => {
    expect(builder).toContain("Preview as fan");
    expect(builder).toContain("AuraLinkView");
    expect(builder).toContain("previewAuras");
  });
});
