// Public provider endpoint. Signature verification is the only caller authorization.
import { createFileRoute } from "@tanstack/react-router";
import { verifyWebhook } from "@/lib/paddle.server";
import { normalizePaymentEvent } from "@/lib/paymentEvents";

export const Route = createFileRoute("/api/public/payments/webhook")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const env = new URL(request.url).searchParams.get("env");
        if (env !== "sandbox" && env !== "live")
          return new Response("Unknown environment", { status: 400 });
        let verified;
        try {
          verified = await verifyWebhook(request, env);
        } catch {
          return new Response("Invalid payment signature", { status: 400 });
        }
        try {
          const event = normalizePaymentEvent(
            verified.eventType,
            verified.data,
            verified.eventId,
            verified.occurredAt,
            env,
          );
          if (!event) return Response.json({ received: true });
          const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
          const { data: notices, error } = await supabaseAdmin.rpc("apply_payment_event", {
            _event: event,
          });
          if (error) throw new Error("Payment update could not be saved");
          if (Array.isArray(notices)) {
            const { startRun } = await import("@lovable.dev/workflows-sdk");
            const { paymentNotification } = await import("@/lib/workflows/payment-notification");
            for (const id of notices) {
              if (typeof id !== "string") continue;
              const { data: generation, error: claimError } = await supabaseAdmin.rpc(
                "claim_payment_notice",
                { _id: id },
              );
              if (claimError || generation === null)
                throw new Error("Notification recovery could not be claimed");
              const run = await startRun(
                paymentNotification,
                { notificationId: id },
                { idempotencyKey: `payment:${id}:${generation}` },
              );
              const { error: writeError } = await supabaseAdmin
                .from("payment_notifications")
                .update({ run_id: run.runId })
                .eq("id", id);
              if (writeError) throw new Error("Notification delivery could not be recorded");
            }
          }
          return Response.json({ received: true });
        } catch (error) {
          console.error(
            "[payments webhook] update failed",
            error instanceof Error ? error.message : "Unknown error",
          );
          return new Response("Payment update temporarily unavailable", { status: 503 });
        }
      },
    },
  },
});
