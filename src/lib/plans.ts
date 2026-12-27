// The three Auragram plans, their prices and their limits. Client-safe.
// The database enforces the same numbers (plan_limit / plan_for_user in the
// plans migration): change both together.

export type PlanId = "free" | "pro" | "studio";
export type BillingInterval = "month" | "year";
export type LimitKey =
  | "auras"
  | "auralinks"
  | "artist_profiles"
  | "assistant_daily"
  | "insights_days";

/** null means unlimited. */
export const PLAN_LIMITS: Record<PlanId, Record<LimitKey, number | null>> = {
  free: { auras: 3, auralinks: 1, artist_profiles: 1, assistant_daily: 10, insights_days: 7 },
  pro: { auras: null, auralinks: 3, artist_profiles: 3, assistant_daily: 100, insights_days: 90 },
  studio: {
    auras: null,
    auralinks: null,
    artist_profiles: null,
    assistant_daily: 500,
    insights_days: null,
  },
};

export const PLANS: Record<
  PlanId,
  { name: string; tagline: string; monthly: number; yearly: number; productId: string | null }
> = {
  free: {
    name: "Free",
    tagline: "Make your first Auras and one AuraLink.",
    monthly: 0,
    yearly: 0,
    productId: null,
  },
  pro: {
    name: "Pro",
    tagline: "For artists releasing music regularly.",
    monthly: 9,
    yearly: 79,
    productId: "pro_plan",
  },
  studio: {
    name: "Studio",
    tagline: "Unlimited Auras, AuraLinks, and artist identities.",
    monthly: 24,
    yearly: 199,
    productId: "studio_plan",
  },
};

export const PLAN_ORDER: PlanId[] = ["free", "pro", "studio"];

export const PRICE_IDS = ["pro_monthly", "pro_yearly", "studio_monthly", "studio_yearly"] as const;
export type PriceId = (typeof PRICE_IDS)[number];

export function priceIdFor(plan: Exclude<PlanId, "free">, interval: BillingInterval): PriceId {
  return `${plan}_${interval === "month" ? "monthly" : "yearly"}` as PriceId;
}

export function planFromProductId(productId: string | null | undefined): PlanId {
  if (productId === "studio_plan") return "studio";
  if (productId === "pro_plan") return "pro";
  return "free";
}

export function intervalFromPriceId(priceId: string | null | undefined): BillingInterval | null {
  if (!priceId) return null;
  if (priceId.endsWith("_yearly")) return "year";
  if (priceId.endsWith("_monthly")) return "month";
  return null;
}

export type SubscriptionLike = {
  product_id: string;
  status: string;
  current_period_end: string | null;
  paid_through_at?: string | null;
  access_ended_at?: string | null;
};

/** Whether a subscription still gives access: paid, in trial, retrying a failed payment, or cancelled but already paid for. */
export function subscriptionGivesAccess(sub: SubscriptionLike, now: number = Date.now()): boolean {
  const end = sub.paid_through_at ? Date.parse(sub.paid_through_at) : null;
  const ended = sub.access_ended_at ? Date.parse(sub.access_ended_at) : null;
  return (
    ["active", "trialing", "past_due", "canceled"].includes(sub.status) &&
    end !== null &&
    end > now &&
    (ended === null || ended > now)
  );
}

/** The best plan any of the account's subscriptions gives right now. */
export function resolvePlan(subs: SubscriptionLike[], now: number = Date.now()): PlanId {
  let best: PlanId = "free";
  for (const sub of subs) {
    if (!subscriptionGivesAccess(sub, now)) continue;
    const plan = planFromProductId(sub.product_id);
    if (PLAN_ORDER.indexOf(plan) > PLAN_ORDER.indexOf(best)) best = plan;
  }
  return best;
}

export function limitFor(plan: PlanId, key: LimitKey): number | null {
  return PLAN_LIMITS[plan][key];
}

/** True when one more item would go past the plan's limit. */
export function atLimit(plan: PlanId, key: LimitKey, used: number): boolean {
  const limit = limitFor(plan, key);
  return limit !== null && used >= limit;
}

export function insightsRangeLabel(plan: PlanId): string {
  const days = limitFor(plan, "insights_days");
  return days === null ? "All time" : `Last ${days} days`;
}

export type UpgradeReason =
  | "auras"
  | "auralinks"
  | "artist_profiles"
  | "assistant"
  | "insights"
  | "badge";

export const UPGRADE_COPY: Record<UpgradeReason, { title: string; body: string }> = {
  auras: {
    title: "You've saved 3 Auras",
    body: "Free keeps 3 saved Auras. Pro and Studio save as many as you make. Everything you've already made stays exactly as it is.",
  },
  auralinks: {
    title: "You've reached your AuraLink limit",
    body: "Free includes 1 AuraLink and Pro includes 3. Studio has no limit. Your existing AuraLinks stay live.",
  },
  artist_profiles: {
    title: "You've reached your artist identity limit",
    body: "Free includes 1 artist identity and Pro includes 3. Studio has no limit.",
  },
  assistant: {
    title: "That's today's assistant messages",
    body: "Free includes 10 messages a day. Pro includes 100 and Studio 500. Your count resets at midnight UTC.",
  },
  insights: {
    title: "See further back",
    body: "Free shows the last 7 days of AuraLink insights. Pro shows 90 days and Studio shows everything.",
  },
  badge: {
    title: "Hide the Auragram badge",
    body: 'On Pro and Studio you can remove the "Made with Auragram" badge from your AuraLink.',
  },
};

/** Reads the reason out of a database plan-limit error, or null for any other error. */
export function planLimitReason(error: unknown): UpgradeReason | null {
  const message =
    error && typeof error === "object" && "message" in error
      ? String((error as { message: unknown }).message)
      : "";
  const match = /PLAN_LIMIT:(auras|auralinks|artist_profiles)/.exec(message);
  return match ? (match[1] as UpgradeReason) : null;
}
