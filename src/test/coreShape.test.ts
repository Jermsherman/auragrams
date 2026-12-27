import { describe, expect, it } from "vitest";
import {
  DEFAULT_CORE_SHAPE,
  normalizeCoreShape,
  readCoreShape,
} from "@/lib/coreShape";
import { buildCubeMesh, buildHeartMesh } from "@/lib/coreMesh";

describe("normalizeCoreShape", () => {
  it("keeps sphere, heart, and cube", () => {
    expect(normalizeCoreShape("sphere")).toBe("sphere");
    expect(normalizeCoreShape("heart")).toBe("heart");
    expect(normalizeCoreShape("cube")).toBe("cube");
  });

  it("defaults missing, legacy, and invalid values to sphere", () => {
    expect(normalizeCoreShape(undefined)).toBe(DEFAULT_CORE_SHAPE);
    expect(normalizeCoreShape(null)).toBe("sphere");
    expect(normalizeCoreShape("")).toBe("sphere");
    expect(normalizeCoreShape("orb")).toBe("sphere");
    expect(normalizeCoreShape("HEART")).toBe("heart");
    expect(normalizeCoreShape("Cube")).toBe("cube");
    expect(normalizeCoreShape(12)).toBe("sphere");
    expect(normalizeCoreShape({ coreShape: "heart" })).toBe("sphere");
  });

  it("reads coreShape from track, visual_style, or extra payloads", () => {
    expect(readCoreShape({ coreShape: "heart" })).toBe("heart");
    expect(readCoreShape({ visual_style: { coreShape: "cube" } })).toBe("cube");
    expect(readCoreShape({ extra: { coreShape: "heart" } })).toBe("heart");
    expect(readCoreShape({})).toBe("sphere");
    expect(readCoreShape(null)).toBe("sphere");
  });
});

describe("core meshes", () => {
  it("builds non-empty heart and cube geometry", () => {
    const heart = buildHeartMesh();
    const cube = buildCubeMesh();
    expect(heart.positions.length).toBeGreaterThan(30);
    expect(heart.indices.length).toBeGreaterThan(30);
    expect(cube.positions.length).toBeGreaterThan(30);
    expect(cube.indices.length).toBeGreaterThan(30);
  });
});
