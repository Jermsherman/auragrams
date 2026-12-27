import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  LANDING_AURA_DETAIL,
  LANDING_AURA_EXPLAINER,
  LANDING_FREE_NOTE,
  LANDING_HEADLINE,
  LANDING_HEADLINE_ACCENT,
  LANDING_PRIMARY_CTA,
  LANDING_RIGHTS_NOTE,
  LANDING_SIGNIN_CTA,
  LANDING_STEPS,
  LANDING_SUBHEAD,
} from "@/lib/landingCopy";
import { getHomepageFaqs } from "@/lib/faq";
import { PLANS } from "@/lib/plans";

describe("signed-out landing copy", () => {
  it("explains the product and offers one create action plus sign-in", () => {
    expect(`${LANDING_HEADLINE} ${LANDING_HEADLINE_ACCENT}`.toLowerCase()).toContain("aura");
    expect(LANDING_HEADLINE_ACCENT.toLowerCase()).toContain("living aura");
    expect(LANDING_SUBHEAD).toBe("Music-driven visuals. A playable artist page. One link to share.");
    expect(LANDING_SUBHEAD.toLowerCase()).not.toContain("rights");
    expect(LANDING_RIGHTS_NOTE.toLowerCase()).toContain("rights");
    expect(LANDING_PRIMARY_CTA).toBe("Upload a song");
    expect(LANDING_SIGNIN_CTA).toBe("Sign in");
    expect(LANDING_FREE_NOTE.toLowerCase()).toContain("no account");
  });

  it("describes the current create and share path without stale jargon", () => {
    const blob = [
      LANDING_HEADLINE,
      LANDING_HEADLINE_ACCENT,
      LANDING_SUBHEAD,
      LANDING_AURA_EXPLAINER,
      LANDING_AURA_DETAIL,
      ...LANDING_STEPS.map((s) => `${s.t} ${s.d}`),
    ].join(" ");
    expect(blob).toMatch(/artist page/i);
    expect(blob).not.toMatch(/canonical/i);
    expect(blob).not.toMatch(/artifact/i);
    expect(blob).not.toMatch(/claim your aura/i);
    expect(blob).not.toMatch(/\benergy\b/i);
    expect(blob).not.toMatch(/\d+%/);
    expect(blob).not.toMatch(/Track details such as tempo/i);
    expect(blob).not.toMatch(/\bHeart\b/);
    expect(blob).not.toMatch(/\bCube\b/);
  });

  it("keeps Heart and Cube off the signed-out homepage", () => {
    const home = readFileSync(resolve("src/routes/index.tsx"), "utf8");
    const preview = readFileSync(resolve("src/components/LandingArtistPreview.tsx"), "utf8");
    expect(home).not.toMatch(/\bHeart\b/);
    expect(home).not.toMatch(/\bCube\b/);
    expect(home).not.toMatch(/Choose a core shape/);
    expect(home).not.toMatch(/Play a sample/);
    expect(home).toMatch(/LandingUpload/);
    expect(preview).not.toMatch(/coreShape: "heart"/);
    expect(preview).not.toMatch(/coreShape: "cube"/);
  });

  it("asks first-visit questions on the homepage FAQ", () => {
    const questions = getHomepageFaqs().map((item) => item.q);
    expect(questions).toContain("What is an Aura?");
    expect(questions).toContain("Do I need an account to try it?");
    expect(questions.join(" ")).not.toMatch(/non-static/i);
  });

  it("does not describe Studio as having no ceilings", () => {
    expect(PLANS.studio.tagline.toLowerCase()).not.toContain("no ceilings");
    expect(PLANS.studio.tagline.toLowerCase()).toContain("unlimited");
  });
});
