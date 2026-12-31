/** @vitest-environment jsdom */
import "./setup";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { AuraLinkView } from "@/components/AuraLinkView";
import { getAuraPlayback } from "@/lib/audioStorage";
import type { AuraLinkPage } from "@/lib/auralink";
import type { SavedAura } from "@/lib/farm";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

vi.mock("@tanstack/react-router", () => ({
  Link: ({
    children,
    to,
    params,
    ...rest
  }: {
    children: ReactNode;
    to: string;
    params?: Record<string, string>;
  } & Record<string, unknown>) => {
    let href = to;
    if (params) {
      for (const [key, value] of Object.entries(params)) {
        href = href.replace(`$${key}`, value);
      }
    }
    return (
      <a href={href} {...rest}>
        {children}
      </a>
    );
  },
}));

vi.mock("@/components/Aurascope", () => ({
  Aurascope: ({ aura }: { aura: { id?: string; coreShape?: string } }) => (
    <div data-testid="aurascope" data-aura-id={aura.id} data-core-shape={aura.coreShape ?? "sphere"} />
  ),
}));

vi.mock("@/components/Logo", () => ({
  Logo: () => <div>Auragram</div>,
}));

vi.mock("@/lib/audioStorage", () => ({
  getAuraPlayback: vi.fn().mockResolvedValue({ error: "unavailable" }),
}));

vi.mock("@/assets/auragram-mark.png", () => ({ default: "mark.png" }));

function song(id: string, over: Partial<SavedAura> = {}): SavedAura {
  return {
    id,
    createdAt: 1,
    trackTitle: over.trackTitle ?? id,
    artistName: "Lumen",
    artistHandle: "lumen",
    sourceType: "upload",
    moodTags: [],
    auraName: over.auraName ?? id,
    auraDescription: "",
    energyLevel: 0.5,
    palette: "dreamy",
    seed: 1,
    status: "public",
    audioPublicUrl: "https://example.test/audio.mp3",
    coreShape: "sphere",
    ...over,
  };
}

function mixedPage(over: Partial<AuraLinkPage> = {}): AuraLinkPage {
  return {
    id: "page-1",
    createdAt: 1,
    updatedAt: 2,
    title: "Night Drive",
    artistName: "Lumen",
    handleSlug: "lumen",
    mode: "mixed",
    selectedAuraIds: ["song-1", "song-2"],
    featuredAuraId: "song-1",
    streamingLinks: [
      { id: "s1", platformName: "spotify", label: "Spotify", url: "https://open.spotify.com", order: 0 },
    ],
    socialLinks: [],
    customLinks: [],
    theme: {
      name: "midnight",
      mode: "preset",
      preset: "midnight",
      sectionOrder: ["profile", "socials", "auras", "streaming", "custom"],
    },
    visibility: "public",
    ...over,
  };
}

describe("public AuraLink artist page", () => {
  afterEach(() => cleanup());

  it("keeps a featured playable hero and compact queue when 2+ songs are attached", async () => {
    const user = userEvent.setup();
    render(
      <AuraLinkView
        page={mixedPage()}
        auras={[
          song("song-1", { trackTitle: "First Light", coreShape: "heart", songNote: "Keep the vocal close." }),
          song("song-2", { trackTitle: "Second Wave", coreShape: "cube" }),
        ]}
        showLogo={false}
      />,
    );

    const hero = screen.getByTestId("featured-hero");
    expect(hero).toHaveTextContent("First Light");
    expect(hero.getAttribute("data-core-shape")).toBe("heart");
    expect(screen.getByTestId("featured-artist-note")).toHaveTextContent("Keep the vocal close.");
    expect(screen.getByRole("button", { name: "Play" })).toBeTruthy();
    expect(screen.getByTestId("track-queue")).toBeTruthy();
    expect(screen.getByTestId("track-queue-item-song-1")).toBeTruthy();
    expect(screen.getByTestId("track-queue-item-song-2")).toBeTruthy();

    await user.click(screen.getByRole("button", { name: "Select Second Wave in the featured player" }));
    expect(screen.getByTestId("featured-hero")).toHaveTextContent("Second Wave");
    expect(screen.getByTestId("featured-hero").getAttribute("data-core-shape")).toBe("cube");
  });

  it("stops the old recording and cues the selected song, including the return trip", async () => {
    const user = userEvent.setup();
    const first = song("song-1", { audioPublicUrl: "https://example.test/first.wav" });
    const second = song("song-2", { audioPublicUrl: "https://example.test/second.wav" });
    render(<AuraLinkView page={mixedPage()} auras={[first, second]} />);
    const audio = () => screen.getByTestId("featured-hero").querySelector("audio")!;
    const original = audio();
    const pause = vi.spyOn(original, "pause").mockImplementation(() => {});
    Object.defineProperty(original, "paused", { value: false });
    fireEvent.play(original);
    expect(screen.getByRole("button", { name: "Pause" })).toBeTruthy();

    await user.click(screen.getByTestId("track-queue-item-song-2").querySelector("button")!);
    expect(audio().src).toBe(second.audioPublicUrl);
    expect(pause).toHaveBeenCalled();
    expect(audio().currentTime).toBe(0);
    expect(screen.getByRole("button", { name: "Play" })).toBeTruthy();

    await user.click(screen.getByTestId("track-queue-item-song-1").querySelector("button")!);
    expect(audio().src).toBe(first.audioPublicUrl);
    expect(audio().currentTime).toBe(0);
  });

  it("ignores a late playback URL refresh after selecting a different song", async () => {
    const user = userEvent.setup();
    let finish!: (result: Awaited<ReturnType<typeof getAuraPlayback>>) => void;
    vi.mocked(getAuraPlayback).mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
    const second = song("song-2", { audioPublicUrl: "https://example.test/second.wav" });
    render(<AuraLinkView page={mixedPage()} auras={[song("song-1"), second]} />);
    const audio = () => screen.getByTestId("featured-hero").querySelector("audio")!;
    fireEvent.error(audio());
    await user.click(screen.getByTestId("track-queue-item-song-2").querySelector("button")!);
    await act(async () => finish({ url: "https://example.test/refreshed-first.wav" }));
    expect(audio().src).toBe(second.audioPublicUrl);
  });

  it("renders music above secondary external links when music-first is saved", () => {
    render(
      <AuraLinkView
        page={mixedPage()}
        auras={[song("song-1"), song("song-2")]}
        showLogo={false}
      />,
    );
    const catalog = screen.getByTestId("section-auras");
    const links = screen.getByTestId("section-streaming");
    expect(catalog.compareDocumentPosition(links) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("keeps legacy pages without sectionOrder on links-first layout", () => {
    render(
      <AuraLinkView
        page={mixedPage({ theme: "midnight" })}
        auras={[song("song-1"), song("song-2")]}
        showLogo={false}
      />,
    );
    const catalog = screen.getByTestId("section-auras");
    const links = screen.getByTestId("section-streaming");
    expect(links.compareDocumentPosition(catalog) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("still renders links-only AuraLinks cleanly", () => {
    render(
      <AuraLinkView
        page={mixedPage({
          mode: "streaming_links",
          selectedAuraIds: [],
          featuredAuraId: undefined,
        })}
        auras={[]}
        showLogo={false}
      />,
    );
    expect(screen.queryByTestId("section-auras")).toBeNull();
    expect(screen.queryByTestId("featured-hero")).toBeNull();
    expect(screen.getByTestId("section-streaming")).toHaveTextContent("Spotify");
  });

  it("does not duplicate featured song art as the artist avatar", () => {
    render(
      <AuraLinkView
        page={mixedPage({ profileImageUrl: undefined })}
        auras={[song("song-1", { trackTitle: "First Light" }), song("song-2")]}
        showLogo={false}
      />,
    );
    expect(screen.getByTestId("artist-monogram")).toHaveTextContent("L");
    expect(screen.queryByTestId("artist-avatar")).toBeNull();
    const header = screen.getByTestId("artist-header");
    expect(header.querySelector("[data-testid='aurascope']")).toBeNull();
    expect(screen.getByTestId("featured-hero").querySelector("[data-testid='aurascope']")).toBeTruthy();
  });

  it("shows a Follow CTA with the artist header", () => {
    render(
      <AuraLinkView
        page={mixedPage()}
        auras={[song("song-1")]}
        showLogo={false}
        social={{ username: "lumen", followers: 12, following: 3, isFollowing: false, onFollow: () => undefined }}
      />,
    );
    expect(screen.getByTestId("follow-cta")).toHaveTextContent("Follow");
    expect(screen.getByTestId("artist-handle")).toHaveTextContent("@lumen");
  });
});

describe("artist profile join and missing fallback", () => {
  const root = resolve(import.meta.dirname, "../..");
  const profileRoute = readFileSync(resolve(root, "src/routes/u.$username.tsx"), "utf8");
  const builder = readFileSync(resolve(root, "src/components/AuraLinkBuilder.tsx"), "utf8");
  const publicRoute = readFileSync(resolve(root, "src/routes/l.$slug.tsx"), "utf8");

  it("joins /u/$username to the primary published AuraLink and keeps both URLs", () => {
    expect(profileRoute).toContain("getPrimaryPublicAuraLinkForUser");
    expect(profileRoute).toContain("AuraLinkView");
    expect(profileRoute).toContain('to="/l/$slug"');
    expect(profileRoute).toContain("/u/$username");
    expect(publicRoute).toContain('createFileRoute("/l/$slug")');
  });

  it("renders Discover, Search, and Create actions for a missing profile", () => {
    expect(profileRoute).toContain('data-testid="missing-profile"');
    expect(profileRoute).toContain('data-testid="missing-profile-discover"');
    expect(profileRoute).toContain('data-testid="missing-profile-search"');
    expect(profileRoute).toContain('data-testid="missing-profile-create"');
    expect(profileRoute).not.toContain("No artist with that username.</div>");
  });

  it("keeps builder preview-as-fan on the same eligibility and music-first defaults", () => {
    expect(builder).toContain("Preview as fan");
    expect(builder).toContain('data-testid="preview-as-fan"');
    expect(builder).toContain("eligibleSelectedIds");
    expect(builder).toContain("previewFeaturedId");
    expect(builder).toContain("music-first-toggle");
    expect(builder).toContain("builder-action-bar");
    expect(builder).toContain("Featured Hero track");
  });
});
