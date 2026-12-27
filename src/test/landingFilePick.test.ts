import { describe, expect, it } from "vitest";
import { checkLandingFileBasics } from "@/lib/landingFilePick";
import { flags } from "@/lib/featureFlags";

describe("landing file checks", () => {
  it("rejects a non-audio file and an oversized recording before decode", () => {
    const text = new File(["hello"], "notes.txt", { type: "text/plain" });
    expect(checkLandingFileBasics(text)).toMatch(/audio file/i);

    const huge = new File([new Uint8Array(8)], "song.wav", { type: "audio/wav" });
    Object.defineProperty(huge, "size", { value: 100 * 1024 * 1024 + 1 });
    expect(checkLandingFileBasics(huge)).toMatch(/100 MB/);
  });

  it("keeps the sample artist page off by default", () => {
    expect(flags.enableSampleArtistPage).toBe(false);
  });
});
