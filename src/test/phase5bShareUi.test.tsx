/** @vitest-environment jsdom */
import "./setup";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { AuraShareDialog } from "@/components/AuraShareDialog";
import { AuraShareCard } from "@/components/AuraShareCard";
import { UploadedAuraView } from "@/components/UploadedAuraView";
import type { Track } from "@/lib/tracks";
import { excerptDistinctionCopy, timestampSongShareUrl } from "@/lib/songShare";

vi.mock("@tanstack/react-router", () => ({
  Link: ({ children, to }: { children: ReactNode; to: string }) => <a href={to}>{children}</a>,
}));

vi.mock("@/components/Aurascope", () => ({
  Aurascope: ({ aura }: { aura: { coreShape?: string } }) => (
    <div data-testid="aurascope" data-core-shape={aura.coreShape ?? "sphere"} />
  ),
  aurascopeAuraFromTrack: (track: Track) => ({
    palette: track.palette,
    colors: track.colors,
    auraName: track.auraName,
    coreShape: track.coreShape,
  }),
}));

vi.mock("@/components/AudioUploadPlayer", () => ({
  AudioUploadPlayer: () => <div data-testid="audio-player" />,
}));

vi.mock("@/components/AuraAtmosphere", () => ({
  AuraAtmosphere: () => null,
}));

vi.mock("@/assets/auragram-mark.png", () => ({ default: "mark.png" }));

vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
}));

const track: Track = {
  id: "aura-song-1",
  title: "Night Drive",
  artist: "Test Artist",
  artistHandle: "test",
  seed: 1,
  createdAt: Date.now(),
  moods: ["Warm", "Tender"],
  palette: "dreamy",
  auraName: "Violet Hour",
  energy: 0.91,
  description: "",
  hasLocalAudio: true,
  coreShape: "cube",
  paletteName: "Dusk Violet",
  songNote: "Keep the late-night vocal.",
  musicalKey: "A minor",
  keyDetected: true,
  keyConfidence: 0.7,
  audioDurationSeconds: 96,
  soundMeasurements: { bass: 0.5, mid: 0.3, treble: 0.2 },
  audioIdentity: {
    v: 1,
    signature: "abcd1234abcd1234",
    serial: "#000123",
    seed: 1,
    durationSec: 96,
    bpm: 92,
    bpmConfidence: 0.8,
    levels: [12, 40, 18],
    liftAtSec: 30,
  },
};

afterEach(() => cleanup());

describe("uploaded song result view", () => {
  it("shows Core, separated layers, and no numeric energy rating", () => {
    const { container } = render(
      <UploadedAuraView
        track={track}
        audioUrl="blob:song"
        audioLoading={false}
        reading={null}
        reveal={false}
        isOwner
        isGuestCreator={false}
        claiming={false}
        saved
        auraStatus="public"
        note={track.songNote ?? ""}
        canEditNote
        onSaveNote={() => {}}
        onSave={() => {}}
        onShare={() => {}}
        onShareCard={() => {}}
        onDelete={() => {}}
      />,
    );

    expect(screen.getByTestId("result-core").textContent).toMatch(/Cube/);
    expect(screen.getByTestId("recording-measurements")).toHaveTextContent("Track details");
    expect(screen.getByTestId("editable-styling")).toHaveTextContent("Aura style");
    expect(screen.getByTestId("approved-public-words")).toHaveTextContent("Moods & artist note");
    expect(screen.getByTestId("styling-core").textContent).toBe("Cube");
    expect(screen.getByTestId("public-moods").textContent).toMatch(/Warm/);
    expect(container.textContent).not.toMatch(/energy rating|energy score/i);
    expect(container.textContent).not.toMatch(/\b0\.91\b/);
    expect(container.textContent).not.toMatch(/\b91\s*\/\s*100\b/);
  });
});

describe("separated share actions", () => {
  it("shows Copy song link, Share artist page, Share from 0:12, and Save artwork for a published song", async () => {
    const user = userEvent.setup();
    render(
      <AuraShareDialog
        track={track}
        shareUrl="https://auragram.example/aura/aura-song-1"
        auraStatus="public"
        artistPageSlug="night-drive"
        currentTimeSec={12}
        durationSec={96}
        open
        onOpenChange={() => {}}
      />,
    );

    expect(screen.getByTestId("share-action-song")).toHaveTextContent("Copy song link");
    expect(screen.getByTestId("share-action-artist")).toHaveTextContent("Share artist page");
    expect(screen.getByTestId("share-action-moment")).toHaveTextContent("Share from 0:12");
    expect(screen.getByTestId("share-action-artwork")).toHaveTextContent("Save artwork");
    expect(screen.getByTestId("listener-link-note").textContent).toBe(
      "Anyone with this link can hear the full song.",
    );

    await user.click(screen.getByTestId("share-action-moment"));
    expect(screen.getByTestId("timestamp-vs-excerpt").textContent).toBe(excerptDistinctionCopy());
    expect(screen.getByTestId("timestamp-explanation").textContent).toMatch(/not a clipped or restricted excerpt/i);
    expect(screen.getByTestId("moment-share-url").textContent).toContain("?t=12");
    expect(screen.getByTestId("moment-preview").textContent).toMatch(/full track at 0:12/);
    expect(timestampSongShareUrl({ auraId: track.id, seconds: 12, status: "public" })).toContain("?t=12");
  });

  it("hides fan Share artist page when no public page exists and offers Create artist page to the owner", () => {
    const { rerender } = render(
      <AuraShareDialog
        track={track}
        shareUrl="https://auragram.example/aura/aura-song-1"
        auraStatus="public"
        artistPageSlug={null}
        isOwner={false}
        currentTimeSec={38}
        open
        onOpenChange={() => {}}
      />,
    );
    expect(screen.queryByTestId("share-action-artist")).toBeNull();

    rerender(
      <AuraShareDialog
        track={track}
        shareUrl="https://auragram.example/aura/aura-song-1"
        auraStatus="public"
        artistPageSlug={null}
        isOwner
        currentTimeSec={38}
        open
        onOpenChange={() => {}}
      />,
    );
    expect(screen.getByTestId("share-action-artist")).toHaveTextContent("Create artist page");
  });

  it("hides song and timestamp links for drafts and keeps artwork free of a fan URL", async () => {
    const user = userEvent.setup();
    const { container } = render(
      <AuraShareDialog
        track={track}
        shareUrl="https://auragram.example/aura/aura-song-1"
        auraStatus="draft"
        artistPageSlug="night-drive"
        isOwner
        currentTimeSec={12}
        open
        onOpenChange={() => {}}
        onChooseAudience={() => {}}
      />,
    );

    expect(screen.queryByTestId("share-action-song")).toBeNull();
    expect(screen.queryByTestId("share-action-moment")).toBeNull();
    expect(screen.getByTestId("share-action-artist")).toBeTruthy();
    expect(screen.getByTestId("share-action-artwork")).toBeTruthy();
    expect(screen.getByTestId("choose-audience")).toHaveTextContent("Choose audience");
    expect(screen.getByTestId("draft-share-private")).toBeTruthy();
    expect(screen.queryByTestId("fan-share-url")).toBeNull();
    expect(container.textContent).not.toContain("/aura/aura-song-1");

    await user.click(screen.getByTestId("share-action-artwork"));
    expect(screen.getByTestId("artwork-only-note").textContent).toMatch(/no fan song URL/);
  });

  it("does not print a fan URL on draft artwork cards", () => {
    const { container } = render(
      <AuraShareCard
        variant="square"
        auraName="Violet Hour"
        trackTitle="Night Drive"
        artist="Test Artist"
        palette="dreamy"
        traits={["warm"]}
        shareUrl="https://auragram.example/aura/aura-song-1"
        auraStatus="draft"
        coreShape="cube"
      />,
    );
    expect(container.textContent).not.toContain("/aura/");
    expect(container.textContent).not.toMatch(/energy rating/i);
  });
});
