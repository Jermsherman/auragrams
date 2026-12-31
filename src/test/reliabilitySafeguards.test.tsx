/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { AuraVisualBoundary } from "@/components/AuraVisualBoundary";
import { PlanetAura } from "@/components/PlanetAura";
import { AudioUploadPlayer } from "@/components/AudioUploadPlayer";
import { artworkVisualReady, waitForArtworkReady } from "@/lib/artworkReady";
import { analysisRunIsCurrent, startAnalysisRun } from "@/lib/analysisRun";
import { checkLandingFileBasics } from "@/lib/landingFilePick";
import { validateAudioFile } from "@/lib/audioStorage";
import { normalizePlanetSettings } from "@/lib/planetAura";
import { readArtworkBackup, readVisualStyle, visualStylePayload } from "@/lib/visualStyle";
import { getTrack, saveTrack, type Track } from "@/lib/tracks";
import { getSavedAuras, saveAuraFromTrack } from "@/lib/farm";
import { writeLocalJson } from "@/lib/safeStorage";
import { claimGuestAura } from "@/lib/guestClaim";
import { getPendingAura, setPendingAura } from "@/lib/pendingAura";

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: () => ({
      select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null }) }) }),
      upsert: async () => ({ error: null }),
    }),
    auth: { getUser: async () => ({ data: { user: null } }) },
    storage: { from: () => ({ upload: async () => ({ error: null }), getPublicUrl: () => ({ data: { publicUrl: "" } }) }) },
    rpc: async () => ({ data: [], error: null }),
  },
}));

function Boom(): never {
  throw new Error("visual boom");
}

function baseTrack(over: Partial<Track> = {}): Track {
  return {
    id: "safe-1",
    title: "Night Drive",
    artist: "Test Artist",
    artistHandle: "test",
    seed: 12,
    createdAt: 1,
    moods: ["Warm"],
    palette: "dreamy",
    auraName: "Indigo Drift",
    energy: 0.5,
    description: "",
    coreShape: "sphere",
    ...over,
  };
}

describe("reliability safeguards", () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("falls back when an Aura visual throws", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    render(
      <AuraVisualBoundary label="Aura">
        <Boom />
      </AuraVisualBoundary>,
    );
    expect(screen.getByTestId("aura-visual-fallback")).toBeTruthy();
    spy.mockRestore();
  });

  it("sanitizes NaN seeds, unknown versions, and invalid planet settings", () => {
    expect(readVisualStyle(null)).toBeUndefined();
    expect(readVisualStyle({ version: "planet-v9", seed: 19 })).toBeUndefined();
    const style = readVisualStyle({
      version: "planet-v1",
      seed: Number.NaN,
      surface: "crystal",
      ringWidth: 99,
      glowIntensity: Number.POSITIVE_INFINITY,
      colors: ["nope", "#gg0000", ""],
      ringColor: "oklch(0.8 0.1 40)",
    });
    expect(style?.version).toBe("planet-v1");
    expect(style?.seed).toBeUndefined();
    expect(style?.surface).toBe("marbled");
    expect(style?.ringWidth).toBeLessThanOrEqual(2.2);
    expect(style?.glowIntensity).toBe(1);
    expect(style?.colors).toBeUndefined();
    expect(style?.ringColor).toBeUndefined();
    const payload = visualStylePayload(style);
    expect(payload.version).toBe("planet-v1");
    expect(JSON.stringify(payload)).not.toMatch(/NaN|Infinity/);
    expect(visualStylePayload({ version: "planet-v9", seed: 3 } as Track["visualStyle"])).toEqual({});
    expect(readArtworkBackup({ coreShape: "nope", visualStyle: { version: "planet-v9" } })?.visualStyle).toBeUndefined();
  });

  it("clamps out-of-range and non-finite planet numbers", () => {
    const next = normalizePlanetSettings({
      textureScale: Number.NaN,
      contrast: -4,
      ringDistance: 8,
      spinSpeed: Number.POSITIVE_INFINITY,
      planetScale: 0.1,
    });
    expect(next.textureScale).toBe(1);
    expect(next.contrast).toBe(0.55);
    expect(next.ringDistance).toBe(1.18);
    expect(next.spinSpeed).toBe(1);
    expect(next.planetScale).toBe(0.72);
    expect(normalizePlanetSettings({ react: { bass: Number.NaN } }).react.bass).toBe(1);
  });

  it("does not persist an unknown visual style version", () => {
    saveTrack(baseTrack({ visualStyle: { version: "planet-v9", seed: 3 } as Track["visualStyle"] }));
    expect(getTrack("safe-1")?.visualStyle).toBeUndefined();
    saveAuraFromTrack(baseTrack({
      visualStyle: { version: "orb-v1", seed: 4, ringWidth: 99, colors: ["bad", "#112233", "#445566"] } as Track["visualStyle"],
    }));
    expect(getSavedAuras()[0]?.visualStyle?.version).toBe("orb-v1");
    expect(getSavedAuras()[0]?.visualStyle?.ringWidth).toBeLessThanOrEqual(2.2);
    expect(getSavedAuras()[0]?.visualStyle?.colors).toBeUndefined();
  });

  it("throws a retryable error when local storage is full", () => {
    const spy = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("quota", "QuotaExceededError");
    });
    expect(() => saveTrack(baseTrack())).toThrow(/try again/i);
    expect(writeLocalJson("auragram:tracks", {})).toBe(false);
    spy.mockRestore();
  });

  it("does not crash when local storage is blocked", () => {
    const spy = vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new DOMException("blocked", "SecurityError");
    });
    expect(getTrack("safe-1")).toBeNull();
    spy.mockRestore();
  });

  it("rejects empty, oversized, and unsupported audio files before analysis", () => {
    const empty = new File([], "empty.wav", { type: "audio/wav" });
    expect(checkLandingFileBasics(empty)).toMatch(/empty/i);
    const huge = new File([new Uint8Array(8)], "song.wav", { type: "audio/wav" });
    Object.defineProperty(huge, "size", { value: 100 * 1024 * 1024 + 1 });
    expect(checkLandingFileBasics(huge)).toMatch(/100 MB/);
    const text = new File(["hello"], "notes.txt", { type: "text/plain" });
    expect(validateAudioFile(text)).toMatch(/audio file/i);
  });

  it("ignores a stale analysis after the file is replaced", () => {
    const first = startAnalysisRun(0);
    const second = startAnalysisRun(first);
    expect(analysisRunIsCurrent(second, first)).toBe(false);
    expect(analysisRunIsCurrent(second, second)).toBe(true);
  });

  it("keeps the guest Aura when claiming it fails", async () => {
    const track = baseTrack({ id: "guest-keep" });
    saveTrack(track);
    saveAuraFromTrack(track);
    setPendingAura({ id: track.id, createdAt: Date.now() });
    const result = await claimGuestAura({
      auraId: track.id,
      claimQuery: "1",
      signedIn: true,
      getTrack,
      getSaved: (id) => getSavedAuras().find((a) => a.id === id),
      recoverAudio: async () => new File(["abc"], "night.mp3", { type: "audio/mpeg" }),
      uploadAudio: async () => ({
        storagePath: "user/guest-keep/night.mp3",
        publicUrl: "",
        fileName: "night.mp3",
        mimeType: "audio/mpeg",
        sizeBytes: 3,
      }),
      saveToCloud: async () => {
        throw new Error("temporary cloud error");
      },
    });
    expect(result.status).toBe("failed");
    expect(getPendingAura()?.id).toBe(track.id);
    expect(getTrack(track.id)?.title).toBe("Night Drive");
  });

  it("falls back to a static planet when the canvas cannot paint", async () => {
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
    render(
      <PlanetAura seed={19} colors={["#ffc37c", "#fb507d", "#7436b9"]} size={120} label="Fallback planet" />,
    );
    await waitFor(() => {
      expect(screen.getByTestId("planet-fallback")).toBeTruthy();
    });
    expect(screen.getByTestId("planet-fallback").getAttribute("data-painted")).toBe("true");
  });

  it("shows a playback error without throwing", async () => {
    vi.spyOn(HTMLMediaElement.prototype, "play").mockRejectedValue(new Error("play blocked"));
    render(<AudioUploadPlayer src="blob:missing" />);
    fireEvent.click(screen.getByLabelText("Play"));
    await waitFor(() => {
      expect(screen.getByRole("alert").textContent).toMatch(/Playback could not start/i);
    });
  });

  it("treats a painted planet, fallback, or orb as export-ready", async () => {
    const root = document.createElement("div");
    expect(artworkVisualReady(root)).toBe(false);
    const blankPlanet = document.createElement("div");
    blankPlanet.setAttribute("data-renderer", "planet-v1");
    const canvas = document.createElement("canvas");
    canvas.width = 64;
    canvas.height = 64;
    blankPlanet.appendChild(canvas);
    root.appendChild(blankPlanet);
    expect(artworkVisualReady(root)).toBe(false);
    const painted = document.createElement("div");
    painted.setAttribute("data-painted", "true");
    root.appendChild(painted);
    expect(artworkVisualReady(root)).toBe(true);
    await expect(waitForArtworkReady(root, { timeoutMs: 50, intervalMs: 10 })).resolves.toBe(true);
    await expect(waitForArtworkReady(document.createElement("div"), { timeoutMs: 40, intervalMs: 10 })).resolves.toBe(false);
  });
});
