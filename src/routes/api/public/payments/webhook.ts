// Payment events: keeps each account's plan in step with what they pay for.
// Public by necessity (the payment provider calls it); every request is
// signature-verified before anything is read or written.
import { createFileRoute } from "@tanstack/react-router";
import { EventName, verifyWebhook, type PaddleEnv } from "@/lib/paddle.server";

type SubscriptionEventData = {
  id: string;
  customerId: string;
  status: string;
  customData?: Record<string, unknown> | null;
  currentBillingPeriod?: { startsAt?: string; endsAt?: string } | null;
  scheduledChange?: { action?: string } | null;
  items: Array<{
    price?: { id?: string; importMeta?: { externalId?: string | null } | null } | null;
    product?: { id?: string; importMeta?: { externalId?: string | null } | null } | null;
  }>;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function syncSubscription(data: SubscriptionEventData, env: PaddleEnv, occurredAt: string, canceled: boolean) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

  const { data: existing } = await supabaseAdmin
    .from("subscriptions")
    .select("id, last_event_at")
    .eq("paddle_subscription_id", data.id)
    .maybeSingle();
  // Events can arrive out of order: never let an older one overwrite a newer one.
  if (existing?.last_event_at && new Date(existing.last_event_at).getTime() > new Date(occurredAt).getTime()) return;

  const period: { current_period_start?: string; current_period_end?: string } = {};
  if (data.currentBillingPeriod?.startsAt) period.current_period_start = data.currentBillingPeriod.startsAt;
  if (data.currentBillingPeriod?.endsAt) period.current_period_end = data.currentBillingPeriod.endsAt;

  if (canceled) {
    if (!existing) return;
    await supabaseAdmin
      .from("subscriptions")
      .update({ status: "canceled", cancel_at_period_end: false, last_event_at: occurredAt, updated_at: new Date().toISOString() })
      .eq("id", existing.id)
      .eq("environment", env);
    return;
  }

  const item = data.items[0];
  const priceId = item?.price?.importMeta?.externalId;
  const productId = item?.product?.importMeta?.externalId;
  if (!priceId || !productId) {
    console.warn("[payments webhook] skipping subscription: missing importMeta.externalId", {
      rawPriceId: item?.price?.id,
      rawProductId: item?.product?.id,
    });
    return;
  }

  const common = {
    product_id: productId,
    price_id: priceId,
    status: data.status,
    cancel_at_period_end: data.scheduledChange?.action === "cancel",
    last_event_at: occurredAt,
    updated_at: new Date().toISOString(),
    ...period,
  };

  if (existing) {
    await supabaseAdmin.from("subscriptions").update(common).eq("id", existing.id).eq("environment", env);
    return;
  }

  const userId = data.customData?.["userId"];
  if (typeof userId !== "string" || !UUID.test(userId)) {
    console.error("[payments webhook] no userId in customData for", data.id);
    return;
  }
  await supabaseAdmin.from("subscriptions").upsert(
    {
      user_id: userId,
      paddle_subscription_id: data.id,
      paddle_customer_id: data.customerId,
      environment: env,
      ...common,
    },
    { onConflict: "paddle_subscription_id" },
  );
}

export const Route = createFileRoute("/api/public/payments/webhook")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const envParam = new URL(request.url).searchParams.get("env");
        if (envParam !== "sandbox" && envParam !== "live") return new Response("Unknown environment", { status: 400 });
        try {
          const event = await verifyWebhook(request, envParam);
          const occurredAt = event.occurredAt ?? new Date().toISOString();
          switch (event.eventType) {
            case EventName.SubscriptionCreated:
            case EventName.SubscriptionUpdated:
              await syncSubscription(event.data as unknown as SubscriptionEventData, envParam, occurredAt, false);
              break;
            case EventName.SubscriptionCanceled:
              await syncSubscription(event.data as unknown as SubscriptionEventData, envParam, occurredAt, true);
              break;
            default:
              break;
          }
          return Response.json({ received: true });
        } catch (error) {
          console.error("[payments webhook] rejected", error instanceof Error ? error.message : error);
          return new Response("Webhook error", { status: 400 });
        }
      },
    },
  },
});
