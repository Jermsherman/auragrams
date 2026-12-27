import { describe, expect, it } from "vitest";
import {
  clampSongTimestamp,
  parseSongTimestampSeconds,
  resolveSongTimestamp,
} from "@/lib/songTimestamp";

describe("safe ?t= timestamp parsing", () => {
  it("accepts a valid in-range second", () => {
    expect(parseSongTimestampSeconds(12)).toBe(12);
    expect(parseSongTimestampSeconds("12")).toBe(12);
    expect(resolveSongTimestamp("12", 180)).toBe(12);
  });

  it("clamps out-of-range values to the track duration", () => {
    expect(clampSongTimestamp(240, 180)).toBe(180);
    expect(resolveSongTimestamp(999, 42)).toBe(42);
  });

  it("ignores negative values", () => {
    expect(parseSongTimestampSeconds(-5)).toBeNull();
    expect(parseSongTimestampSeconds("-1")).toBeNull();
    expect(resolveSongTimestamp(-8, 120)).toBeNull();
  });

  it("ignores NaN and non-numeric values", () => {
    expect(parseSongTimestampSeconds(Number.NaN)).toBeNull();
    expect(parseSongTimestampSeconds("nope")).toBeNull();
    expect(parseSongTimestampSeconds("")).toBeNull();
    expect(parseSongTimestampSeconds(undefined)).toBeNull();
    expect(resolveSongTimestamp("abc", 90)).toBeNull();
  });
});
