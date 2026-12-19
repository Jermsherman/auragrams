import { describe, expect, it } from "vitest";
import { normalizePaymentEvent } from "@/lib/paymentEvents";

const at = "2026-12-19T05:00:00Z";
const raw = {
  id: "sub_test123",
  customerId: "ctm_test123",
  status: "active",
  customData: { userId: "00000000-0000-4000-8000-000000000001" },
  currentBillingPeriod: { startsAt: at, endsAt: "2027-01-19T05:00:00Z" },
  items: [
    {
      price: { importMeta: { externalId: "pro_monthly" } },
      product: { importMeta: { externalId: "pro_plan" } },
    },
  ],
};

describe("verified payment normalization", () => {
  it("keeps test and live events explicitly separated", () => {
    expect(
      normalizePaymentEvent("subscription.created", raw, "evt_test123", at, "sandbox")?.environment,
    ).toBe("sandbox");
    expect(
      normalizePaymentEvent("subscription.created", raw, "evt_test123", at, "live")?.environment,
    ).toBe("live");
  });
  it("uses the actual effective cancellation date", () => {
    expect(
      normalizePaymentEvent(
        "subscription.canceled",
        { ...raw, canceledAt: at },
        "evt_test123",
        at,
        "live",
      ),
    ).toMatchObject({ canceledAt: at });
  });
  it("only a completed payment supplies a paid-through deadline", () => {
    const transaction = { subscriptionId: raw.id, billingPeriod: raw.currentBillingPeriod };
    expect(
      normalizePaymentEvent("transaction.payment_failed", transaction, "evt_test123", at, "live"),
    ).toMatchObject({ paidEnd: null });
    expect(
      normalizePaymentEvent("transaction.completed", transaction, "evt_test123", at, "live"),
    ).toMatchObject({ paidEnd: raw.currentBillingPeriod.endsAt });
  });
  it("rejects mismatched or unrecognized paid tiers", () => {
    expect(() =>
      normalizePaymentEvent(
        "subscription.updated",
        {
          ...raw,
          items: [
            {
              price: { importMeta: { externalId: "studio_yearly" } },
              product: { importMeta: { externalId: "pro_plan" } },
            },
          ],
        },
        "evt_test123",
        at,
        "live",
      ),
    ).toThrow();
  });
  it("ignores non-subscription purchases and unrelated events", () => {
    expect(
      normalizePaymentEvent(
        "transaction.completed",
        { subscriptionId: null, billingPeriod: null },
        "evt_test123",
        at,
        "live",
      ),
    ).toBeNull();
    expect(normalizePaymentEvent("customer.updated", {}, "evt_test123", at, "live")).toBeNull();
  });
});
