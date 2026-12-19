import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { resolvePlan, type PlanId } from "@/lib/plans";
import { getPaddleEnvironment } from "@/lib/paddle";

export type PlanUsage = {
  plan: PlanId;
  auras: number;
  auralinks: number;
  artistProfiles: number;
  assistantUsed: number;
};

let cache: { userId: string; usage: PlanUsage; billingPlan: PlanId } | null = null;
let loadError: string | null = null;
const listeners = new Set<() => void>();

const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);

/** Reloads the signed-in account's plan and usage, and updates every screen showing it. */
export async function refreshPlanUsage(): Promise<PlanUsage | null> {
  const { data: sess } = await supabase.auth.getSession();
  const userId = sess.session?.user.id;
  if (!userId) {
    cache = null;
    listeners.forEach((l) => l());
    return null;
  }
  const [result, billing] = await Promise.all([
    supabase.rpc("get_plan_usage"),
    supabase
      .from("subscriptions")
      .select("product_id,status,current_period_end,paid_through_at,access_ended_at")
      .eq("user_id", userId)
      .eq("environment", getPaddleEnvironment()),
  ]);
  const { data, error } = result;
  if (error || billing.error || !data || typeof data !== "object" || Array.isArray(data)) {
    loadError = "Your plan couldn't load. Please try again.";
    cache = null;
    listeners.forEach((l) => l());
    return null;
  }
  const { data: latest } = await supabase.auth.getSession();
  if (latest.session?.user.id !== userId) return null;
  loadError = null;
  const raw = data as Record<string, unknown>;
  const plan = raw["plan"] === "pro" || raw["plan"] === "studio" ? raw["plan"] : "free";
  const usage: PlanUsage = {
    plan,
    auras: num(raw["auras"]),
    auralinks: num(raw["auralinks"]),
    artistProfiles: num(raw["artist_profiles"]),
    assistantUsed: num(raw["assistant_used"]),
  };
  cache = { userId, usage, billingPlan: resolvePlan(billing.data ?? []) };
  listeners.forEach((l) => l());
  return usage;
}

/** The signed-in account's plan and usage; null while loading or signed out. */
export function usePlan(): {
  usage: PlanUsage | null;
  plan: PlanId;
  billingPlan: PlanId;
  error: string | null;
  refresh: () => Promise<PlanUsage | null>;
} {
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const [, tick] = useState(0);

  useEffect(() => {
    const listener = () => tick((n) => n + 1);
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }, []);

  useEffect(() => {
    if (!userId) return;
    void refreshPlanUsage();
    const onFocus = () => {
      void refreshPlanUsage();
    };
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [userId]);

  const usage = userId && cache?.userId === userId ? cache.usage : null;
  return {
    usage,
    plan: usage?.plan ?? "free",
    billingPlan: userId && cache?.userId === userId ? cache.billingPlan : "free",
    error: userId ? loadError : null,
    refresh: refreshPlanUsage,
  };
}
