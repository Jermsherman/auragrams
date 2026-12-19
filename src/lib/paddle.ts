// Browser side of checkout. The preview uses the test environment and the
// published site the live one; which is decided by the token baked into the build.
import { preparePlanCheckout } from "@/lib/payments.functions";
import { supabase } from "@/integrations/supabase/client";
import type { PriceId } from "@/lib/plans";

const clientToken = import.meta.env["VITE_PAYMENTS_CLIENT_TOKEN"] as string | undefined;

type PaddleCheckoutEvent = { name?: string };

declare global {
  interface Window {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    Paddle: any;
  }
}

export function getPaddleEnvironment(): "sandbox" | "live" {
  return clientToken?.startsWith("test_") ? "sandbox" : "live";
}

let initPromise: Promise<void> | null = null;
const completedListeners = new Set<() => void>();

/** Runs when a checkout finishes paying. Returns an unsubscribe. */
export function onCheckoutCompleted(listener: () => void): () => void {
  completedListeners.add(listener);
  return () => completedListeners.delete(listener);
}

export function initializePaddle(): Promise<void> {
  if (initPromise) return initPromise;
  if (!clientToken) return Promise.reject(new Error("Payments are not configured"));
  initPromise = new Promise<void>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://cdn.paddle.com/paddle/v2/paddle.js";
    script.onload = () => {
      window.Paddle.Environment.set(
        getPaddleEnvironment() === "sandbox" ? "sandbox" : "production",
      );
      window.Paddle.Initialize({
        token: clientToken,
        eventCallback: (event: PaddleCheckoutEvent) => {
          if (event?.name === "checkout.completed") completedListeners.forEach((l) => l());
        },
      });
      resolve();
    };
    script.onerror = () => {
      initPromise = null;
      reject(new Error("Checkout could not load"));
    };
    document.head.appendChild(script);
  });
  return initPromise;
}

export async function openPlanCheckout(options: {
  priceId: PriceId;
  userId: string;
  email?: string | undefined;
}) {
  await initializePaddle();
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error("Sign in before choosing a plan");
  const prepared = await preparePlanCheckout({
    data: { priceId: options.priceId, environment: getPaddleEnvironment() },
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!prepared.ok) throw new Error(prepared.error);
  window.Paddle.Checkout.open({
    transactionId: prepared.transactionId,
    customer: options.email ? { email: options.email } : undefined,
    customData: { userId: options.userId },
    settings: {
      displayMode: "overlay",
      successUrl: `${window.location.origin}/billing?checkout=success`,
      allowLogout: false,
      variant: "one-page",
      theme: "dark",
    },
  });
}
