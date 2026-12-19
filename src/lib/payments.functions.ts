// Server functions for checkout and billing.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { getPaddleClient, resolvePriceId } from "./paddle.server";
import { PRICE_IDS, subscriptionGivesAccess } from "./plans";

const EnvSchema = z.enum(["sandbox", "live"]);

/** Turns a readable price id (pro_monthly) into the id checkout needs. */
export const resolvePaddlePrice = createServerFn({ method: "GET" })
  .inputValidator((raw: unknown) => z.object({ priceId: z.enum(PRICE_IDS), environment: EnvSchema }).parse(raw))
  .handler(async ({ data }) => resolvePriceId(data.environment, data.priceId));

export type BillingResult = { ok: true; url?: string } | { ok: false; error: string };

/** A fresh link to the hosted billing page: cancel, payment method, invoices. */
export const getBillingPortalUrl = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((raw: unknown) => z.object({ environment: EnvSchema }).parse(raw))
  .handler(async ({ data, context }): Promise<BillingResult> => {
    const { data: sub } = await context.supabase
      .from("subscriptions")
      .select("paddle_customer_id, paddle_subscription_id")
      .eq("user_id", context.userId)
      .eq("environment", data.environment)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (!sub) return { ok: false, error: "There's no paid plan on this account yet." };
    try {
      const session = await getPaddleClient(data.environment).customerPortalSessions.create(sub.paddle_customer_id, [
        sub.paddle_subscription_id,
      ]);
      return { ok: true, url: session.urls.general.overview };
    } catch (error) {
      console.error("[getBillingPortalUrl] failed", error);
      return { ok: false, error: "We couldn't open billing just now. Please try again." };
    }
  });

/** Moves the account's current paid plan to another price (upgrade, downgrade, monthly or yearly). */
export const changeSubscriptionPrice = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((raw: unknown) => z.object({ priceId: z.enum(PRICE_IDS), environment: EnvSchema }).parse(raw))
  .handler(async ({ data, context }): Promise<BillingResult> => {
    const { data: subs } = await context.supabase
      .from("subscriptions")
      .select("paddle_subscription_id, product_id, price_id, status, current_period_end, cancel_at_period_end")
      .eq("user_id", context.userId)
      .eq("environment", data.environment)
      .order("created_at", { ascending: false });
    const current = (subs ?? []).find((s) => s.status !== "canceled" && subscriptionGivesAccess(s));
    if (!current) return { ok: false, error: "There's no active plan to change. Choose a plan to start." };
    if (current.price_id === data.priceId) return { ok: false, error: "You're already on this plan." };
    if (current.cancel_at_period_end) {
      return { ok: false, error: "This plan is set to cancel. Open billing to keep it, then change plans." };
    }
    try {
      const priceId = await resolvePriceId(data.environment, data.priceId);
      await getPaddleClient(data.environment).subscriptions.update(current.paddle_subscription_id, {
        items: [{ priceId, quantity: 1 }],
        prorationBillingMode: "prorated_immediately",
      });
      return { ok: true };
    } catch (error) {
      console.error("[changeSubscriptionPrice] failed", error);
      return { ok: false, error: "We couldn't change your plan just now. Please try again." };
    }
  });
