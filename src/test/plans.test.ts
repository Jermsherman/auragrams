import { describe, expect, it } from "vitest";
import {
  PLANS,
  atLimit,
  insightsRangeLabel,
  limitFor,
  planLimitReason,
  priceIdFor,
  resolvePlan,
  subscriptionGivesAccess,
} from "@/lib/plans";

const NOW = Date.parse("2026-12-19T00:00:00Z");
const inDays = (d: number) => new Date(NOW + d * 86_400_000).toISOString();

describe("plan prices", () => {
  it("are Free, Pro $9 ($79/yr) and Studio $24 ($199/yr)", () => {
    expect([PLANS.free.monthly, PLANS.pro.monthly, PLANS.studio.monthly]).toEqual([0, 9, 24]);
    expect([PLANS.pro.yearly, PLANS.studio.yearly]).toEqual([79, 199]);
    expect(priceIdFor("studio", "year")).toBe("studio_yearly");
  });
});

describe("plan limits", () => {
  it("Free saves 3 Auras, Pro and Studio are unlimited", () => {
    expect(atLimit("free", "auras", 2)).toBe(false);
    expect(atLimit("free", "auras", 3)).toBe(true);
    expect(atLimit("pro", "auras", 500)).toBe(false);
    expect(atLimit("studio", "auras", 500)).toBe(false);
  });
  it("AuraLinks: 1 on Free, 3 on Pro, unlimited on Studio", () => {
    expect(atLimit("free", "auralinks", 1)).toBe(true);
    expect(atLimit("pro", "auralinks", 2)).toBe(false);
    expect(atLimit("pro", "auralinks", 3)).toBe(true);
    expect(atLimit("studio", "auralinks", 40)).toBe(false);
  });
  it("artist identities: 1, 3, unlimited", () => {
    expect([
      limitFor("free", "artist_profiles"),
      limitFor("pro", "artist_profiles"),
      limitFor("studio", "artist_profiles"),
    ]).toEqual([1, 3, null]);
  });
  it("assistant messages a day: 10, 100, 500", () => {
    expect(atLimit("free", "assistant_daily", 9)).toBe(false);
    expect(atLimit("free", "assistant_daily", 10)).toBe(true);
    expect([limitFor("pro", "assistant_daily"), limitFor("studio", "assistant_daily")]).toEqual([
      100, 500,
    ]);
  });
  it("insights history: 7 days, 90 days, all time", () => {
    expect([
      insightsRangeLabel("free"),
      insightsRangeLabel("pro"),
      insightsRangeLabel("studio"),
    ]).toEqual(["Last 7 days", "Last 90 days", "All time"]);
  });
});

describe("which plan an account is on", () => {
  it("is Free with no subscription", () => {
    expect(resolvePlan([], NOW)).toBe("free");
  });
  it("follows an active subscription", () => {
    expect(
      resolvePlan(
        [
          {
            product_id: "pro_plan",
            status: "active",
            current_period_end: inDays(20),
            paid_through_at: inDays(20),
          },
        ],
        NOW,
      ),
    ).toBe("pro");
    expect(
      resolvePlan(
        [
          {
            product_id: "studio_plan",
            status: "trialing",
            current_period_end: null,
            paid_through_at: inDays(5),
          },
        ],
        NOW,
      ),
    ).toBe("studio");
  });
  it("keeps a cancelled plan until the paid period ends, then drops to Free", () => {
    const sub = {
      product_id: "studio_plan",
      status: "canceled",
      current_period_end: null,
      paid_through_at: inDays(5),
    };
    expect(resolvePlan([sub], NOW)).toBe("studio");
    expect(resolvePlan([sub], NOW + 6 * 86_400_000)).toBe("free");
  });
  it("ignores paused and unknown products", () => {
    expect(
      subscriptionGivesAccess(
        {
          product_id: "pro_plan",
          status: "paused",
          current_period_end: null,
          paid_through_at: inDays(5),
        },
        NOW,
      ),
    ).toBe(false);
    expect(
      resolvePlan(
        [
          {
            product_id: "something_else",
            status: "active",
            current_period_end: null,
            paid_through_at: inDays(5),
          },
        ],
        NOW,
      ),
    ).toBe("free");
  });
  it("takes the higher plan when an old and a new subscription overlap", () => {
    expect(
      resolvePlan(
        [
          {
            product_id: "pro_plan",
            status: "canceled",
            current_period_end: null,
            paid_through_at: inDays(3),
          },
          {
            product_id: "studio_plan",
            status: "active",
            current_period_end: null,
            paid_through_at: inDays(30),
          },
        ],
        NOW,
      ),
    ).toBe("studio");
  });
});

describe("plan limit errors", () => {
  it("recognises the database's limit error and nothing else", () => {
    expect(planLimitReason({ message: "PLAN_LIMIT:auralinks" })).toBe("auralinks");
    expect(planLimitReason(new Error("PLAN_LIMIT:auras"))).toBe("auras");
    expect(planLimitReason(new Error("duplicate key value"))).toBeNull();
    expect(planLimitReason(null)).toBeNull();
  });
});

describe("no failed-payment grace", () => {
  it("ends exactly at the paid deadline, not the advanced unpaid billing period", () => {
    const sub = {
      product_id: "pro_plan",
      status: "past_due",
      current_period_end: inDays(30),
      paid_through_at: inDays(0),
    };
    expect(subscriptionGivesAccess(sub, NOW - 1)).toBe(true);
    expect(subscriptionGivesAccess(sub, NOW)).toBe(false);
    expect(subscriptionGivesAccess({ ...sub, paid_through_at: inDays(30) }, NOW)).toBe(true);
  });
  it("does not grant unconfirmed or immediately-ended access", () => {
    expect(
      subscriptionGivesAccess(
        { product_id: "pro_plan", status: "past_due", current_period_end: inDays(30) },
        NOW,
      ),
    ).toBe(false);
    expect(
      subscriptionGivesAccess(
        {
          product_id: "studio_plan",
          status: "canceled",
          current_period_end: inDays(30),
          paid_through_at: inDays(30),
          access_ended_at: inDays(0),
        },
        NOW,
      ),
    ).toBe(false);
  });
  it("moves to a lower tier immediately without retaining an old higher plan", () => {
    expect(
      resolvePlan(
        [
          {
            product_id: "pro_plan",
            status: "active",
            current_period_end: inDays(30),
            paid_through_at: inDays(30),
          },
        ],
        NOW,
      ),
    ).toBe("pro");
  });
});
