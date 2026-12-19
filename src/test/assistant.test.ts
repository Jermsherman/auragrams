import { describe, expect, it } from "vitest";
import { sanitizeActions } from "@/lib/assistant";

describe("assistant actions", () => {
  it("only keeps actions Auragram really supports", () => {
    expect(sanitizeActions(["create_aura", "send_fan_email", "/admin", 4, "discover"])).toEqual([
      "create_aura",
      "discover",
    ]);
  });

  it("drops duplicates and caps at three", () => {
    expect(
      sanitizeActions(["guide", "guide", "my_auras", "build_auralink", "discover"]),
    ).toEqual(["guide", "my_auras", "build_auralink"]);
  });

  it("returns nothing for malformed input", () => {
    expect(sanitizeActions("create_aura")).toEqual([]);
  });
});
