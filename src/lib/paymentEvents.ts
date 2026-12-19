import { z } from "zod";
import { PRICE_IDS, planFromProductId } from "./plans";

const iso = z.string().datetime({ offset: true });
const subscription = z.object({
  id: z.string().regex(/^sub_[a-z0-9]+$/),
  customerId: z.string().regex(/^ctm_[a-z0-9]+$/),
  status: z.enum(["active", "trialing", "past_due", "paused", "canceled"]),
  customData: z.object({ userId: z.string().uuid().optional() }).nullable().optional(),
  canceledAt: iso.nullable().optional(),
  currentBillingPeriod: z.object({ startsAt: iso, endsAt: iso }).nullable().optional(),
  scheduledChange: z.object({ action: z.string() }).nullable().optional(),
  items: z
    .array(
      z.object({
        price: z.object({
          importMeta: z
            .object({ externalId: z.string().nullable().optional() })
            .nullable()
            .optional(),
        }),
        product: z.object({
          importMeta: z
            .object({ externalId: z.string().nullable().optional() })
            .nullable()
            .optional(),
        }),
      }),
    )
    .min(1),
});
const transaction = z.object({
  subscriptionId: z
    .string()
    .regex(/^sub_[a-z0-9]+$/)
    .nullable(),
  billingPeriod: z.object({ startsAt: iso, endsAt: iso }).nullable(),
});

/** Only verified provider events may be passed to this normalizer. No customer details leave the server. */
export function normalizePaymentEvent(
  type: string,
  raw: unknown,
  eventId: string,
  occurredAt: string,
  environment: "sandbox" | "live",
) {
  const base = {
    environment,
    eventId: z
      .string()
      .regex(/^evt_[a-z0-9]+$/)
      .parse(eventId),
    occurredAt: iso.parse(occurredAt),
    type,
  };
  if (type === "transaction.completed" || type === "transaction.payment_failed") {
    const data = transaction.parse(raw);
    if (!data.subscriptionId) return null;
    return {
      ...base,
      subscriptionId: data.subscriptionId,
      paidEnd: type === "transaction.completed" ? (data.billingPeriod?.endsAt ?? null) : null,
    };
  }
  if (!["subscription.created", "subscription.updated", "subscription.canceled"].includes(type))
    return null;
  const data = subscription.parse(raw);
  const item = data.items[0];
  const productId = item?.product.importMeta?.externalId;
  const priceId = item?.price.importMeta?.externalId;
  if (
    type !== "subscription.canceled" &&
    (planFromProductId(productId) === "free" ||
      !PRICE_IDS.includes(priceId as (typeof PRICE_IDS)[number]) ||
      !priceId?.startsWith(productId === "pro_plan" ? "pro_" : "studio_"))
  ) {
    throw new Error("Unrecognized subscription catalog reference");
  }
  return {
    ...base,
    subscriptionId: data.id,
    customerId: data.customerId,
    userId: data.customData?.userId ?? null,
    productId: productId ?? null,
    priceId: priceId ?? null,
    status: data.status,
    periodStart: data.currentBillingPeriod?.startsAt ?? null,
    periodEnd: data.currentBillingPeriod?.endsAt ?? null,
    cancelScheduled: data.scheduledChange?.action === "cancel",
    canceledAt: data.canceledAt ?? occurredAt,
  };
}
