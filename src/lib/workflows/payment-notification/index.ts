import { createWorkflow } from "@lovable.dev/workflows-sdk";
import { z } from "zod";
import { notifyOwner } from "@lovable.dev/email-js";
import { PLANS, planFromProductId } from "@/lib/plans";

export const paymentNotification = createWorkflow({
  id: "payment-notification",
  version: "v1",
  description:
    "Notifies the project owner when a paid plan starts or is cancelled. Artist emails await a verified sender domain.",
}).handler(async (ctx) => {
  const notice = await ctx.step(
    "load-notification",
    async () => {
      const { notificationId } = z.object({ notificationId: z.string().uuid() }).parse(ctx.input);
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { data, error } = await supabaseAdmin
        .from("payment_notifications")
        .select("id,environment,kind,plan,access_end,owner_state")
        .eq("id", notificationId)
        .single();
      if (error) throw new Error("Unable to load payment notice");
      return data;
    },
    {
      retry: { maxAttempts: 5, backoff: "exponential", baseMs: 2000 },
      meta: {
        title: "Read payment notice",
        description:
          "Reads one saved purchase or cancellation notice. Keeps test notices clearly marked and does not send artist emails without a verified sender domain.",
      },
    },
  );
  let failure: string | null = null;
  try {
    await ctx.step(
      "notify-owner",
      async () => {
        if (notice.owner_state === "sent") return;
        const prefix = notice.environment === "sandbox" ? "[TEST] " : "";
        const plan = PLANS[planFromProductId(notice.plan)].name;
        const result = await notifyOwner(
          {
            subject: `${prefix}Auragram ${notice.kind === "welcome" ? "subscription started" : "subscription cancelled"}`,
            text: `${plan} ${notice.kind === "welcome" ? "subscription started" : "subscription cancelled"}.${notice.access_end ? `\nPaid access ends: ${notice.access_end}` : ""}\nReview sales in your Lovable Payments dashboard.`,
          },
          { apiKey: process.env["LOVABLE_API_KEY"], idempotencyKey: `payment-owner:${notice.id}` },
        );
        if (!result.sent) throw new Error(result.message);
      },
      {
        retry: { maxAttempts: 8, backoff: "exponential", baseMs: 30000 },
        meta: {
          title: "Notify project owner",
          description:
            "Emails the project owner's Lovable sign-in inbox about this purchase or cancellation. Marks preview purchases as TEST, sends each notice once, and respects Lovable's hourly email limits.",
        },
      },
    );
  } catch (error) {
    failure = error instanceof Error ? error.message : "Notification could not be sent";
  }
  await ctx.step(
    "record-delivery",
    async () => {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { error } = await supabaseAdmin
        .from("payment_notifications")
        .update({ owner_state: failure ? "failed" : "sent" })
        .eq("id", notice.id);
      if (error) throw new Error("Unable to record notification outcome");
      return { sent: !failure };
    },
    {
      retry: { maxAttempts: 5, backoff: "exponential", baseMs: 2000 },
      meta: {
        title: "Record email outcome",
        description:
          "Records whether the owner's notice was sent or failed, without changing the artist's paid access. Artist notices remain waiting for sender-domain setup.",
      },
    },
  );
  if (failure)
    throw new Error(
      "Owner notification failed; a payment-event replay can retry this saved notice.",
    );
  return { sent: !failure };
});
