import { describe, expect, it } from "vitest";
import {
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
    expect(LANDING_SUBHEAD.toLowerCase()).toContain("upload");
    expect(LANDING_SUBHEAD.toLowerCase()).not.toContain("rights");
    expect(LANDING_RIGHTS_NOTE.toLowerCase()).toContain("rights");
    expect(LANDING_PRIMARY_CTA).toBe("Upload a song");
    expect(LANDING_SIGNIN_CTA).toBe("Sign in");
    expect(LANDING_FREE_NOTE.toLowerCase()).toContain("no account");
  });

  it("describes the current create and share path without stale jargon", () => {
    const blob = [LANDING_HEADLINE, LANDING_HEADLINE_ACCENT, LANDING_SUBHEAD, ...LANDING_STEPS.map((s) => `${s.t} ${s.d}`)].join(" ");
    expect(blob).toMatch(/core shape/i);
    expect(blob).toMatch(/artist page/i);
    expect(blob).not.toMatch(/canonical/i);
    expect(blob).not.toMatch(/artifact/i);
    expect(blob).not.toMatch(/claim your aura/i);
    expect(blob).not.toMatch(/\benergy\b/i);
    expect(blob).not.toMatch(/\d+%/);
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
