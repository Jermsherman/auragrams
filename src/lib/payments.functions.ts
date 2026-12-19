// Server functions for checkout and billing.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { getPaddleClient, resolvePriceId } from "./paddle.server";
import { PRICE_IDS, subscriptionGivesAccess } from "./plans";

const EnvSchema = z.enum(["sandbox", "live"]);

/** Turns a readable price id (pro_monthly) into the id checkout needs. */
export const resolvePaddlePrice = createServerFn({ method: "GET" })
  .inputValidator((raw: unknown) =>
    z.object({ priceId: z.enum(PRICE_IDS), environment: EnvSchema }).parse(raw),
  )
  .handler(async ({ data }) => resolvePriceId(data.environment, data.priceId));

export type BillingResult = { ok: true; url?: string } | { ok: false; error: string };

/** An authenticated, reserved provider transaction. Repeated opens reuse it instead of billing twice. */
export const preparePlanCheckout = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((raw: unknown) =>
    z.object({ priceId: z.enum(PRICE_IDS), environment: EnvSchema }).parse(raw),
  )
  .handler(
    async ({
      data,
      context,
    }): Promise<{ ok: true; transactionId: string } | { ok: false; error: string }> => {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { data: reserved, error } = await supabaseAdmin.rpc("reserve_payment_checkout", {
        _user: context.userId,
        _env: data.environment,
        _price: data.priceId,
      });
      if (error)
        return {
          ok: false,
          error:
            "We couldn't start a new checkout. If you already subscribe, manage your plan from billing.",
        };
      if (reserved === "pending")
        return {
          ok: false,
          error: "A checkout is already being prepared. Please try again shortly.",
        };
      if (reserved === "different")
        return {
          ok: false,
          error:
            "You have a checkout open for another plan. Finish that checkout, or close the pending checkout below before choosing a different plan.",
        };
      if (typeof reserved === "string" && reserved.startsWith("txn_"))
        return { ok: true, transactionId: reserved };
      try {
        const priceId = await resolvePriceId(data.environment, data.priceId);
        const transaction = await getPaddleClient(data.environment).transactions.create({
          items: [{ priceId, quantity: 1 }],
          customData: { userId: context.userId },
          collectionMode: "automatic",
        });
        const { error: saveError } = await supabaseAdmin
          .from("payment_checkout_attempts")
          .update({ transaction_id: transaction.id })
          .eq("user_id", context.userId)
          .eq("environment", data.environment);
        if (saveError) throw new Error("Checkout reservation could not be saved");
        return { ok: true, transactionId: transaction.id };
      } catch {
        return {
          ok: false,
          error:
            "Checkout couldn't be prepared. An existing attempt is kept safe to avoid duplicate charges. Please try again later.",
        };
      }
    },
  );

/** Only clear a known checkout after the provider confirms it cannot be paid. */
export const closePendingCheckout = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((raw: unknown) => z.object({ environment: EnvSchema }).parse(raw))
  .handler(async ({ data, context }): Promise<BillingResult> => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: attempt, error } = await supabaseAdmin
      .from("payment_checkout_attempts")
      .select("transaction_id")
      .eq("user_id", context.userId)
      .eq("environment", data.environment)
      .maybeSingle();
    if (error) return { ok: false, error: "Pending checkout couldn't load." };
    if (!attempt) return { ok: true };
    if (!attempt.transaction_id)
      return {
        ok: false,
        error:
          "The checkout is still being prepared or its confirmation is uncertain. It cannot be safely replaced yet.",
      };
    try {
      const client = getPaddleClient(data.environment);
      const transaction = await client.transactions.get(attempt.transaction_id);
      if (transaction.status !== "canceled") {
        if (!["draft", "ready"].includes(transaction.status))
          return {
            ok: false,
            error: "This checkout is processing or paid. Check billing before starting another.",
          };
        const cancelled = await client.transactions.update(transaction.id, { status: "canceled" });
        if (cancelled.status !== "canceled")
          return { ok: false, error: "Checkout couldn't be closed safely." };
      }
      const { error: deleteError } = await supabaseAdmin
        .from("payment_checkout_attempts")
        .delete()
        .eq("user_id", context.userId)
        .eq("environment", data.environment)
        .eq("transaction_id", attempt.transaction_id);
      return deleteError
        ? {
            ok: false,
            error: "Checkout is closed, but its status couldn't be updated. Please try again.",
          }
        : { ok: true };
    } catch {
      return { ok: false, error: "Checkout couldn't be closed. Please try again." };
    }
  });

/** A fresh link to the hosted billing page: cancel, payment method, invoices. */
export const getBillingPortalUrl = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((raw: unknown) => z.object({ environment: EnvSchema }).parse(raw))
  .handler(async ({ data, context }): Promise<BillingResult> => {
    const { data: sub, error: readError } = await context.supabase
      .from("subscriptions")
      .select("paddle_customer_id, paddle_subscription_id")
      .eq("user_id", context.userId)
      .eq("environment", data.environment)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (readError) return { ok: false, error: "Billing couldn't load. Please try again." };
    if (!sub) return { ok: false, error: "There's no paid plan on this account yet." };
    try {
      const session = await getPaddleClient(data.environment).customerPortalSessions.create(
        sub.paddle_customer_id,
        [sub.paddle_subscription_id],
      );
      return { ok: true, url: session.urls.general.overview };
    } catch (error) {
      console.error("[getBillingPortalUrl] failed", error);
      return { ok: false, error: "We couldn't open billing just now. Please try again." };
    }
  });

/** Moves the account's current paid plan to another price (upgrade, downgrade, monthly or yearly). */
export const changeSubscriptionPrice = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((raw: unknown) =>
    z.object({ priceId: z.enum(PRICE_IDS), environment: EnvSchema }).parse(raw),
  )
  .handler(async ({ data, context }): Promise<BillingResult> => {
    const { data: subs, error: readError } = await context.supabase
      .from("subscriptions")
      .select(
        "paddle_subscription_id, product_id, price_id, status, current_period_end, paid_through_at, access_ended_at, cancel_at_period_end",
      )
      .eq("user_id", context.userId)
      .eq("environment", data.environment)
      .order("created_at", { ascending: false });
    if (readError) return { ok: false, error: "Your plan couldn't load. Please try again." };
    const current = (subs ?? []).find((s) => s.status !== "canceled" && subscriptionGivesAccess(s));
    if (!current)
      return { ok: false, error: "There's no active plan to change. Choose a plan to start." };
    if (current.price_id === data.priceId)
      return { ok: false, error: "You're already on this plan." };
    if (current.cancel_at_period_end) {
      return {
        ok: false,
        error: "This plan is set to cancel. Open billing to keep it, then change plans.",
      };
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
