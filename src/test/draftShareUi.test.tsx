/** @vitest-environment jsdom */
import "./setup";
import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { ShareDialog } from "@/components/ShareDialog";
import { AuraShareCard } from "@/components/AuraShareCard";
import type { Track } from "@/lib/tracks";

const updateAuraStatus = vi.fn();

vi.mock("@tanstack/react-router", () => ({
  Link: ({ children, to }: { children: ReactNode; to: string }) => <a href={to}>{children}</a>,
}));

vi.mock("@/lib/auraStatus", async () => {
  const actual = await vi.importActual<typeof import("@/lib/auraStatus")>("@/lib/auraStatus");
  return {
    ...actual,
    updateAuraStatus: (...args: unknown[]) => updateAuraStatus(...args),
  };
});

vi.mock("@/components/AddToAuraLinkDialog", () => ({
  AddToAuraLinkDialog: () => null,
}));

vi.mock("@/components/StoryPreviewDialog", () => ({
  StoryPreviewDialog: () => null,
}));

vi.mock("@/components/Aurascope", () => ({
  Aurascope: () => <div data-testid="aurascope" />,
}));

vi.mock("@/assets/auragram-mark.png", () => ({ default: "mark.png" }));

vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
}));

const track: Track = {
  id: "aura-draft-1",
  title: "Night Drive",
  artist: "Test Artist",
  artistHandle: "test",
  seed: 1,
  createdAt: Date.now(),
  moods: [],
  palette: "dreamy",
  auraName: "Violet Hour",
  energy: 0.5,
  description: "",
  hasLocalAudio: true,
};

const FAN_URL = "https://auragram.example/aura/aura-draft-1";

function stubNavigator(partial: Record<string, unknown>) {
  for (const [key, value] of Object.entries(partial)) {
    Object.defineProperty(navigator, key, {
      configurable: true,
      writable: true,
      value,
    });
  }
}

describe("draft share privacy", () => {
  beforeEach(() => {
    updateAuraStatus.mockReset();
    stubNavigator({
      clipboard: { writeText: vi.fn().mockResolvedValue(undefined) },
      share: vi.fn().mockResolvedValue(undefined),
    });
  });

  afterEach(() => {
    cleanup();
  });

  it("shows Choose audience and artwork-only export, with no fan URL", async () => {
    const onArtworkExport = vi.fn();
    render(
      <ShareDialog
        track={track}
        url={FAN_URL}
        open
        hideTrigger
        auraStatus="draft"
        isOwner
        onArtworkExport={onArtworkExport}
      />,
    );

    expect(screen.getByTestId("draft-share-dialog")).toBeTruthy();
    expect(screen.getByTestId("choose-audience")).toBeTruthy();
    expect(screen.getByTestId("artwork-only-export")).toBeTruthy();
    expect(screen.queryByTestId("fan-share-url")).toBeNull();
    expect(screen.queryByText(FAN_URL)).toBeNull();
    expect(screen.queryByLabelText("Copy song link")).toBeNull();

    await userEvent.click(screen.getByTestId("artwork-only-export"));
    expect(onArtworkExport).toHaveBeenCalled();
  });

  it("canceling audience change leaves the draft unpublished and copies nothing", async () => {
    const onStatusChange = vi.fn();
    render(
      <ShareDialog
        track={track}
        url={FAN_URL}
        open
        hideTrigger
        auraStatus="draft"
        isOwner
        onStatusChange={onStatusChange}
      />,
    );

    await userEvent.click(screen.getByTestId("choose-audience"));
    expect(screen.getByTestId("audience-picker")).toBeTruthy();
    await userEvent.click(screen.getByTestId("cancel-audience"));

    expect(onStatusChange).not.toHaveBeenCalled();
    expect(updateAuraStatus).not.toHaveBeenCalled();
    expect(navigator.clipboard.writeText).not.toHaveBeenCalled();
    expect(screen.queryByTestId("fan-share-url")).toBeNull();
    expect(screen.getByTestId("choose-audience")).toBeTruthy();
  });

  it("does not copy or expose a fan URL when saving the new audience fails", async () => {
    updateAuraStatus.mockRejectedValueOnce(new Error("save failed"));
    const onStatusChange = vi.fn();
    render(
      <ShareDialog
        track={track}
        url={FAN_URL}
        open
        hideTrigger
        auraStatus="draft"
        isOwner
        onStatusChange={onStatusChange}
      />,
    );

    await userEvent.click(screen.getByTestId("choose-audience"));
    await userEvent.click(screen.getByRole("button", { name: /unlisted/i }));

    await waitFor(() => {
      expect(screen.getByTestId("audience-save-error")).toBeTruthy();
    });
    expect(onStatusChange).not.toHaveBeenCalled();
    expect(navigator.clipboard.writeText).not.toHaveBeenCalled();
    expect(screen.queryByText(FAN_URL)).toBeNull();
    expect(screen.queryByTestId("fan-share-url")).toBeNull();
    expect(screen.getByTestId("retry-audience")).toBeTruthy();
  });

  it("treats unknown status as unshareable", () => {
    render(
      <ShareDialog track={track} url={FAN_URL} open hideTrigger auraStatus={null} isOwner />,
    );
    expect(screen.queryByTestId("fan-share-url")).toBeNull();
    expect(screen.getByTestId("choose-audience")).toBeTruthy();
  });

  it("does not expose a song link when the update is denied or returns zero rows", async () => {
    updateAuraStatus.mockRejectedValueOnce(new Error("denied"));
    const onStatusChange = vi.fn();
    render(
      <ShareDialog
        track={track}
        url={FAN_URL}
        open
        hideTrigger
        auraStatus="draft"
        isOwner
        onStatusChange={onStatusChange}
        onArtworkExport={() => {}}
      />,
    );
    await userEvent.click(screen.getByTestId("choose-audience"));
    await userEvent.click(screen.getByRole("button", { name: /unlisted/i }));
    await waitFor(() => {
      expect(screen.getByTestId("audience-save-error")).toBeTruthy();
    });
    expect(onStatusChange).not.toHaveBeenCalled();
    expect(screen.queryByTestId("fan-share-url")).toBeNull();
    expect(screen.getByTestId("artwork-only-export")).toBeTruthy();
  });

  it("retries a failed audience save and then reveals the song link", async () => {
    updateAuraStatus
      .mockRejectedValueOnce(new Error("save failed"))
      .mockResolvedValueOnce({ id: track.id, status: "unlisted" });
    const onStatusChange = vi.fn();
    const { rerender } = render(
      <ShareDialog
        track={track}
        url={FAN_URL}
        open
        hideTrigger
        auraStatus="draft"
        isOwner
        onStatusChange={onStatusChange}
      />,
    );
    await userEvent.click(screen.getByTestId("choose-audience"));
    await userEvent.click(screen.getByRole("button", { name: /unlisted/i }));
    await waitFor(() => {
      expect(screen.getByTestId("retry-audience")).toBeTruthy();
    });
    await userEvent.click(screen.getByTestId("retry-audience"));
    await waitFor(() => {
      expect(onStatusChange).toHaveBeenCalledWith("unlisted");
    });
    rerender(
      <ShareDialog
        track={track}
        url={FAN_URL}
        open
        hideTrigger
        auraStatus="unlisted"
        isOwner
        onStatusChange={onStatusChange}
      />,
    );
    expect(screen.getByTestId("fan-share-url").textContent).toContain(FAN_URL);
  });

  it("lets a published aura copy its working song URL", async () => {
    render(
      <ShareDialog
        track={track}
        url={FAN_URL}
        open
        hideTrigger
        auraStatus="public"
        isOwner
      />,
    );

    expect(screen.getByTestId("published-share-dialog")).toBeTruthy();
    expect(screen.getByTestId("fan-share-url").textContent).toContain(FAN_URL);
    await userEvent.click(screen.getByRole("button", { name: "Copy song link" }));
    expect(navigator.clipboard.writeText).toHaveBeenCalledWith(FAN_URL);
  });

  it("shares a confirmed song link through the native share sheet", async () => {
    const share = vi.fn().mockResolvedValue(undefined);
    stubNavigator({ share });
    render(
      <ShareDialog track={track} url={FAN_URL} open hideTrigger auraStatus="public" isOwner />,
    );
    await userEvent.click(screen.getByTestId("native-share-song"));
    expect(share).toHaveBeenCalledWith({
      title: `${track.title} — ${track.artist}`,
      url: FAN_URL,
    });
  });
});

describe("AuraShareCard draft export", () => {
  it("does not print a fan URL when shareUrl is omitted", () => {
    const { container } = render(
      <AuraShareCard
        variant="square"
        auraName="Violet Hour"
        trackTitle="Night Drive"
        artist="Test Artist"
        palette="dreamy"
        traits={["warm"]}
        shareUrl={FAN_URL}
        auraStatus="draft"
      />,
    );
    expect(container.textContent).not.toContain("/aura/");
    expect(container.textContent).toContain("auragram · discover your song's aura");
  });

  it("does not print a fan URL when status is unknown", () => {
    const { container } = render(
      <AuraShareCard
        variant="square"
        auraName="Violet Hour"
        trackTitle="Night Drive"
        artist="Test Artist"
        palette="dreamy"
        traits={["warm"]}
        shareUrl={FAN_URL}
        auraStatus={null}
      />,
    );
    expect(container.textContent).not.toContain("/aura/");
  });

  it("prints the song URL for a published aura", () => {
    const { container } = render(
      <AuraShareCard
        variant="square"
        auraName="Violet Hour"
        trackTitle="Night Drive"
        artist="Test Artist"
        palette="dreamy"
        traits={["warm"]}
        shareUrl={FAN_URL}
        auraStatus="public"
      />,
    );
    expect(container.textContent).toContain("auragram.example/aura/aura-draft-1");
  });
});
