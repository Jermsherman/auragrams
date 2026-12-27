/** @vitest-environment jsdom */
import { beforeEach, describe, expect, it } from "vitest";
import {
  AUTH_HOP_KEY,
  RETURN_PATH_KEY,
  authUrlForProtectedPath,
  cancelAuthHop,
  captureAndPersistReturnPath,
  destinationAfterOnboarding,
  nextHopAfterSignIn,
  persistReturnPath,
  readPersistedReturnPath,
  resolveReturnPath,
  sanitizeReturnPath,
  splitReturnPath,
} from "@/lib/authReturnPath";

describe("safe redirect sanitization", () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });

  it("keeps internal paths, query, and hash", () => {
    expect(sanitizeReturnPath("/farm")).toBe("/farm");
    expect(sanitizeReturnPath("/auralink")).toBe("/auralink");
    expect(sanitizeReturnPath("/aura/guest-1?claim=1")).toBe("/aura/guest-1?claim=1");
    expect(sanitizeReturnPath("/farm?sort=newest#top")).toBe("/farm?sort=newest#top");
  });

  it("blocks external, protocol-relative, and script redirects", () => {
    expect(sanitizeReturnPath("https://evil.example/phish")).toBe("/create");
    expect(sanitizeReturnPath("http://evil.example")).toBe("/create");
    expect(sanitizeReturnPath("//evil.example/farm")).toBe("/create");
    expect(sanitizeReturnPath("javascript:alert(1)")).toBe("/create");
    expect(sanitizeReturnPath("/\\evil.example")).toBe("/create");
    expect(sanitizeReturnPath("https:%2F%2Fevil.example")).toBe("/create");
  });

  it("never stores /auth or /onboarding, including query variants", () => {
    expect(sanitizeReturnPath("/auth")).toBe("/create");
    expect(sanitizeReturnPath("/auth?redirect=%2Ffarm")).toBe("/create");
    expect(sanitizeReturnPath("/onboarding")).toBe("/create");
    expect(sanitizeReturnPath("/onboarding?redirect=/farm")).toBe("/create");
    persistReturnPath("/auth");
    expect(readPersistedReturnPath()).toBeNull();
  });
});

describe("signed-out /farm and /auralink redirects", () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });

  it("preserves /farm and /auralink and never encodes /auth", () => {
    expect(authUrlForProtectedPath("/farm")).toBe("/auth?redirect=%2Ffarm&mode=signin");
    expect(authUrlForProtectedPath("/auralink")).toBe("/auth?redirect=%2Fauralink&mode=signin");
    expect(authUrlForProtectedPath("/farm")).not.toContain("%2Fauth");
    expect(authUrlForProtectedPath("/auth")).toBe("/auth?redirect=%2Fcreate&mode=signin");
  });

  it("does not rewrite the destination after the router has already moved to /auth", () => {
    captureAndPersistReturnPath({ pathname: "/farm" });
    const rewritten = captureAndPersistReturnPath({ pathname: "/auth", searchStr: "?redirect=%2Ffarm&mode=signin" });
    expect(rewritten).toBe("/farm");
    expect(readPersistedReturnPath()).toBe("/farm");
  });
});

describe("onboarding pass-through", () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });

  it("sends a new account through onboarding and back to the original destination", () => {
    persistReturnPath("/farm");
    expect(nextHopAfterSignIn({ hasUsername: false, redirect: "/farm" })).toEqual({
      kind: "onboarding",
      redirect: "/farm",
    });
    expect(destinationAfterOnboarding("/farm")).toBe("/farm");
    expect(destinationAfterOnboarding("/onboarding")).toBe("/farm");
    expect(destinationAfterOnboarding("/auralink")).toBe("/auralink");
  });

  it("returns a completed account straight to the original destination", () => {
    expect(nextHopAfterSignIn({ hasUsername: true, redirect: "/auralink" })).toEqual({
      kind: "destination",
      path: "/auralink",
    });
  });

  it("restores a persisted destination after an OAuth landing with no query", () => {
    persistReturnPath("/aura/guest-1?claim=1");
    localStorage.setItem(AUTH_HOP_KEY, String(Date.now()));
    expect(resolveReturnPath(undefined)).toBe("/aura/guest-1?claim=1");
    expect(splitReturnPath("/aura/guest-1?claim=1")).toEqual({
      to: "/aura/guest-1",
      search: { claim: "1" },
      hash: undefined,
    });
  });

  it("clears the hop on cancel without inventing a loop", () => {
    persistReturnPath("/farm");
    cancelAuthHop();
    expect(localStorage.getItem(RETURN_PATH_KEY)).toBeNull();
    expect(resolveReturnPath("/auth")).toBe("/create");
  });
});
