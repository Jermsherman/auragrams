import { describe, expect, it } from "vitest";
import { DEFAULT_SECTION_ORDER, LINKS_FIRST_SECTION_ORDER } from "@/lib/auralink";
import { resolveSectionOrder, savedSectionOrder } from "@/lib/auraLinkCatalog";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

describe("AuraLink sectionOrder defaults", () => {
  it("stores music-first sectionOrder on a new page by default", () => {
    const builder = readFileSync(
      resolve(import.meta.dirname, "../components/AuraLinkBuilder.tsx"),
      "utf8",
    );
    expect(builder).toContain("sectionOrder: [...DEFAULT_SECTION_ORDER]");
    expect(DEFAULT_SECTION_ORDER.indexOf("auras")).toBeLessThan(
      DEFAULT_SECTION_ORDER.indexOf("streaming"),
    );
  });

  it("respects every explicit saved sectionOrder", () => {
    expect(
      resolveSectionOrder({
        name: "midnight",
        mode: "preset",
        preset: "midnight",
        sectionOrder: [...DEFAULT_SECTION_ORDER],
      }),
    ).toEqual(DEFAULT_SECTION_ORDER);
    expect(
      resolveSectionOrder({
        name: "midnight",
        mode: "preset",
        preset: "midnight",
        sectionOrder: [...LINKS_FIRST_SECTION_ORDER],
      }),
    ).toEqual(LINKS_FIRST_SECTION_ORDER);
    expect(
      savedSectionOrder({
        name: "custom",
        mode: "custom",
        sectionOrder: ["profile", "custom", "auras", "streaming", "socials"],
      }),
    ).toEqual(["profile", "custom", "auras", "streaming", "socials"]);
  });

  it("keeps legacy pages without sectionOrder on the previous links-first layout", () => {
    expect(resolveSectionOrder("midnight")).toEqual(LINKS_FIRST_SECTION_ORDER);
    expect(resolveSectionOrder({ name: "midnight", mode: "preset", preset: "midnight" })).toEqual(
      LINKS_FIRST_SECTION_ORDER,
    );
    expect(LINKS_FIRST_SECTION_ORDER.indexOf("streaming")).toBeLessThan(
      LINKS_FIRST_SECTION_ORDER.indexOf("auras"),
    );
  });
});
