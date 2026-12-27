/** @vitest-environment jsdom */
import "./setup";
import { describe, expect, it, vi, afterEach } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { updateAuraLink } from "@/lib/auralinkService";
import type { ReactNode } from "react";
import { AddToAuraLinkDialog } from "@/components/AddToAuraLinkDialog";

vi.mock("@tanstack/react-router", () => ({
  Link: ({ children, to }: { children: ReactNode; to: string }) => <a href={to}>{children}</a>,
}));

vi.mock("@/hooks/useAuth", () => ({
  useAuth: () => ({ profile: { id: "profile-1" } }),
}));

vi.mock("@/lib/auralinkService", () => ({
  listMyAuraLinks: vi.fn().mockResolvedValue([
    {
      id: "page-1",
      title: "Public page",
      handleSlug: "public-page",
      selectedAuraIds: [],
      streamingLinks: [],
      customLinks: [],
      socialLinks: [],
      mode: "mixed",
    },
  ]),
  updateAuraLink: vi.fn().mockResolvedValue({ id: "page-1", title: "Public page" }),
}));

describe("AddToAuraLinkDialog eligibility", () => {
  afterEach(() => {
    cleanup();
  });

  it("blocks adding a draft song to a public AuraLink", () => {
    render(
      <AddToAuraLinkDialog aura={{ id: "draft-1", status: "draft" }} open onOpenChange={() => {}} />,
    );
    expect(screen.getByTestId("add-draft-blocked")).toBeTruthy();
  });

  it("warns before adding an unlisted song to a public AuraLink", async () => {
    render(
      <AddToAuraLinkDialog
        aura={{ id: "unlisted-1", status: "unlisted" }}
        open
        onOpenChange={() => {}}
      />,
    );
    const warning = await screen.findByTestId("unlisted-exposure-warning");
    expect(warning.textContent).toMatch(/unlisted/i);
    expect(warning.textContent).toMatch(/public AuraLink/i);
    await screen.findByText("Public page");
  });

  it("does not save an unlisted song when the page row is tapped twice", async () => {
    render(
      <AddToAuraLinkDialog
        aura={{ id: "unlisted-1", status: "unlisted" }}
        open
        onOpenChange={() => {}}
      />,
    );
    const row = await screen.findByText("Public page");
    await userEvent.click(row);
    await userEvent.click(row);
    expect(updateAuraLink).not.toHaveBeenCalled();
    expect(screen.getByTestId("confirm-unlisted-add")).toBeTruthy();
    await userEvent.click(screen.getByTestId("confirm-unlisted-add"));
    expect(updateAuraLink).toHaveBeenCalled();
  });
});
