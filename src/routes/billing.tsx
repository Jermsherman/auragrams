import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useCallback, useEffect, useState } from "react";
import { ExternalLink, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Nav } from "@/components/Nav";
import { RequireAuth } from "@/components/RequireAuth";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Progress } from "@/components/ui/progress";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { usePlan } from "@/hooks/usePlan";
import { getPaddleEnvironment } from "@/lib/paddle";
import { changeSubscriptionPrice, getBillingPortalUrl } from "@/lib/payments.functions";
import {
  PLANS,
  PLAN_LIMITS,
  intervalFromPriceId,
  planFromProductId,
  priceIdFor,
  subscriptionGivesAccess,
  type BillingInterval,
  type PlanId,
  type PriceId,
} from "@/lib/plans";

export const Route = createFileRoute("/billing")({
  validateSearch: (s: Record<string, unknown>): { checkout?: "success" } =>
    s["checkout"] === "success" ? { checkout: "success" } : {},
  head: () => ({
    meta: [
      { title: "Plan & billing — Auragram" },
      {
        name: "description",
        content: "See your Auragram plan, what you've used, and manage billing.",
      },
      { property: "og:title", content: "Plan & billing — Auragram" },
      {
        property: "og:description",
        content: "See your Auragram plan, what you've used, and manage billing.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: () => (
    <RequireAuth requireOnboarding={false}>
      <BillingPage />
    </RequireAuth>
  ),
});

type SubRow = {
  product_id: string;
  price_id: string;
  status: string;
  current_period_end: string | null;
  paid_through_at: string | null;
  access_ended_at: string | null;
  cancel_at_period_end: boolean;
};

const fmtDate = (iso: string | null) =>
  iso
    ? new Date(iso).toLocaleDateString(undefined, {
        year: "numeric",
        month: "long",
        day: "numeric",
      })
    : null;

async function authHeader(): Promise<{ Authorization: string }> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error("signed out");
  return { Authorization: `Bearer ${token}` };
}

function BillingPage() {
  const { user } = useAuth();
  const { usage, plan: livePlan, billingPlan: plan, error: planError, refresh } = usePlan();
  const testMode = getPaddleEnvironment() === "sandbox";
  const search = Route.useSearch();
  const portal = useServerFn(getBillingPortalUrl);
  const change = useServerFn(changeSubscriptionPrice);
  const [sub, setSub] = useState<SubRow | null>(null);
  const [confirmationPending, setConfirmationPending] = useState(false);
  const [subscriptionError, setSubscriptionError] = useState<string | null>(null);
  const [activating, setActivating] = useState(search.checkout === "success");
  const [busy, setBusy] = useState<"portal" | "change" | null>(null);
  const [pending, setPending] = useState<{ priceId: PriceId; label: string } | null>(null);

  const loadSub = useCallback(async () => {
    if (!user) return null;
    const { data, error } = await supabase
      .from("subscriptions")
      .select(
        "product_id, price_id, status, current_period_end, paid_through_at, access_ended_at, cancel_at_period_end",
      )
      .eq("user_id", user.id)
      .eq("environment", getPaddleEnvironment())
      .order("created_at", { ascending: false });
    if (error) {
      setSubscriptionError("Billing couldn't load. Please try again.");
      return null;
    }
    setSubscriptionError(null);
    const rows = (data ?? []) as SubRow[];
    const current =
      rows.find((r) => r.status !== "canceled" && subscriptionGivesAccess(r)) ??
      rows.find((r) => subscriptionGivesAccess(r)) ??
      rows.find((r) => r.status === "past_due") ??
      null;
    setSub(current);
    return current;
  }, [user]);

  useEffect(() => {
    void loadSub();
  }, [loadSub]);

  // After checkout the plan arrives a few seconds later: wait for it.
  useEffect(() => {
    if (!activating) return;
    let cancelled = false;
    (async () => {
      for (let i = 0; i < 15 && !cancelled; i++) {
        const [, current] = await Promise.all([refresh(), loadSub()]);
        if (current && subscriptionGivesAccess(current)) {
          setConfirmationPending(false);
          break;
        }
        if (i === 14 && !cancelled) setConfirmationPending(true);
        await new Promise((r) => setTimeout(r, 2000));
      }
      if (!cancelled) setActivating(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [activating, refresh, loadSub]);

  const openPortal = async () => {
    setBusy("portal");
    try {
      const res = await portal({
        data: { environment: getPaddleEnvironment() },
        headers: await authHeader(),
      });
      if (res.ok && res.url) window.open(res.url, "_blank", "noopener");
      else if (!res.ok) toast.error(res.error);
    } catch {
      toast.error("We couldn't open billing just now. Please try again.");
    } finally {
      setBusy(null);
    }
  };

  const confirmChange = async () => {
    if (!pending) return;
    const target = pending;
    setPending(null);
    setBusy("change");
    try {
      const res = await change({
        data: { priceId: target.priceId, environment: getPaddleEnvironment() },
        headers: await authHeader(),
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(`Done. You're moving to ${target.label}.`);
      for (let i = 0; i < 6; i++) {
        await new Promise((r) => setTimeout(r, 1500));
        const s = await loadSub();
        await refresh();
        if (s?.price_id === target.priceId) break;
      }
    } catch {
      toast.error("We couldn't change your plan just now. Please try again.");
    } finally {
      setBusy(null);
    }
  };

  const subPlan: PlanId = sub ? planFromProductId(sub.product_id) : plan;
  const interval: BillingInterval | null = sub ? intervalFromPriceId(sub.price_id) : null;
  const limits = PLAN_LIMITS[livePlan];
  const end = fmtDate(sub?.access_ended_at ?? sub?.paid_through_at ?? null);
  const statusLine = !sub
    ? plan === "free"
      ? "No payment needed."
      : null
    : sub.status === "canceled" || sub.cancel_at_period_end
      ? `Cancelled. ${PLANS[subPlan].name} stays active until ${end ?? "the end of the period"}, then your account moves to Free.`
      : sub.status === "past_due"
        ? `Your renewal payment didn't go through. Paid access ${plan === "free" ? "has ended" : `ends on ${end ?? "the paid-through date"}`}; there is no grace period. Update your payment method in billing.`
        : end
          ? `Renews on ${end}${interval ? ` · billed ${interval === "month" ? "monthly" : "yearly"}` : ""}.`
          : null;

  const rows: Array<{ label: string; used: number; limit: number | null }> = usage
    ? [
        { label: "Saved Auras", used: usage.auras, limit: limits.auras },
        { label: "AuraLinks", used: usage.auralinks, limit: limits.auralinks },
        { label: "Artist identities", used: usage.artistProfiles, limit: limits.artist_profiles },
        {
          label: "Assistant messages today",
          used: usage.assistantUsed,
          limit: limits.assistant_daily,
        },
      ]
    : [];

  const canChange =
    !!sub &&
    sub.status !== "canceled" &&
    !sub.cancel_at_period_end &&
    subPlan !== "free" &&
    interval !== null;
  const otherPlan: Exclude<PlanId, "free"> = subPlan === "studio" ? "pro" : "studio";
  const otherInterval: BillingInterval = interval === "year" ? "month" : "year";

  return (
    <div className="min-h-screen flex flex-col">
      <Nav showCta={false} />
      <main className="flex-1 mx-auto w-full max-w-2xl px-5 sm:px-8 py-10 sm:py-14 pb-28 sm:pb-16">
        <h1 className="font-display text-3xl sm:text-4xl">Plan &amp; billing</h1>
        {testMode && (
          <p className="mt-3 text-sm text-muted-foreground">
            Test billing only. Test purchases do not unlock live paid limits or remove the public
            Auragram badge.
          </p>
        )}
        {(planError || subscriptionError) && (
          <p className="mt-3 text-sm" role="alert">
            {planError ?? subscriptionError}{" "}
            <button
              type="button"
              className="underline min-h-11"
              onClick={() => {
                void refresh();
                void loadSub();
              }}
            >
              Retry billing
            </button>
          </p>
        )}
        {confirmationPending && (
          <p className="mt-3 text-sm" role="status">
            Your payment confirmation is still pending.{" "}
            <button
              type="button"
              className="underline min-h-11"
              onClick={() => {
                setActivating(true);
                setConfirmationPending(false);
              }}
            >
              Check payment again
            </button>
          </p>
        )}

        <section
          aria-label="Current plan"
          className="mt-6 glass-hero hairline-aura rounded-3xl p-6"
        >
          <div className="text-[10px] uppercase tracking-[0.28em] text-muted-foreground">
            Your plan
          </div>
          <div className="mt-2 flex flex-wrap items-end justify-between gap-3">
            <div className="font-display text-3xl" data-testid="current-plan">
              {!usage ? "Loading…" : PLANS[plan].name}
            </div>
            {plan !== "free" && interval && (
              <div className="text-sm text-muted-foreground">
                ${interval === "month" ? PLANS[subPlan].monthly : PLANS[subPlan].yearly} /{" "}
                {interval}
              </div>
            )}
          </div>
          {activating ? (
            <p
              className="mt-3 inline-flex items-center gap-2 text-sm text-muted-foreground"
              role="status"
            >
              <Loader2 className="h-4 w-4 animate-spin" /> Thanks! Activating your plan…
            </p>
          ) : (
            statusLine && <p className="mt-3 text-sm text-muted-foreground">{statusLine}</p>
          )}

          <div className="mt-5 flex flex-wrap gap-2">
            {plan === "free" && !sub ? (
              <Link
                to="/pricing"
                className="inline-flex min-h-11 items-center rounded-full bg-aura-gradient px-5 text-sm font-medium text-primary-foreground press-depth"
              >
                See plans
              </Link>
            ) : (
              <button
                type="button"
                onClick={() => void openPortal()}
                disabled={busy !== null}
                className="inline-flex min-h-11 items-center gap-2 rounded-full glass-strong px-5 text-sm font-medium disabled:opacity-60"
              >
                {busy === "portal" ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <ExternalLink className="h-4 w-4" />
                )}
                Cancel, payment method &amp; invoices
              </button>
            )}
            {canChange && interval && (
              <>
                <button
                  type="button"
                  disabled={busy !== null}
                  onClick={() =>
                    setPending({
                      priceId: priceIdFor(otherPlan, interval),
                      label: `${PLANS[otherPlan].name} (${interval === "month" ? "monthly" : "yearly"})`,
                    })
                  }
                  className="inline-flex min-h-11 items-center rounded-full glass px-5 text-sm disabled:opacity-60"
                >
                  {otherPlan === "studio" ? "Upgrade to Studio" : "Move to Pro"}
                </button>
                <button
                  type="button"
                  disabled={busy !== null}
                  onClick={() =>
                    setPending({
                      priceId: priceIdFor(subPlan, otherInterval),
                      label: `${PLANS[subPlan].name} (${otherInterval === "month" ? "monthly" : "yearly"})`,
                    })
                  }
                  className="inline-flex min-h-11 items-center rounded-full glass px-5 text-sm disabled:opacity-60"
                >
                  Switch to {otherInterval === "month" ? "monthly" : "yearly"}
                </button>
              </>
            )}
            {busy === "change" && (
              <Loader2 className="h-4 w-4 animate-spin self-center text-muted-foreground" />
            )}
          </div>
        </section>

        <section aria-label="Usage" className="mt-5 glass-card rounded-3xl p-6">
          <h2 className="font-display text-lg">What you&apos;ve used</h2>
          {!usage ? (
            <p className="mt-3 text-sm text-muted-foreground">Loading…</p>
          ) : (
            <ul className="mt-4 space-y-4">
              {rows.map((r) => (
                <li key={r.label}>
                  <div className="flex items-center justify-between gap-3 text-sm">
                    <span>{r.label}</span>
                    <span className="text-muted-foreground">
                      {r.limit === null ? `${r.used} · Unlimited` : `${r.used} of ${r.limit}`}
                    </span>
                  </div>
                  {r.limit !== null && (
                    <Progress
                      className="mt-2 h-1.5"
                      value={Math.min(100, (r.used / r.limit) * 100)}
                    />
                  )}
                </li>
              ))}
            </ul>
          )}
          <p className="mt-5 text-xs text-muted-foreground">
            {testMode ? "These are your live account limits. Test billing above is separate. " : ""}
            Nothing you&apos;ve made is ever removed when a limit applies. Only making more is
            paused.
          </p>
        </section>
      </main>

      <AlertDialog open={!!pending} onOpenChange={(open) => !open && setPending(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Change to {pending?.label}?</AlertDialogTitle>
            <AlertDialogDescription>
              The change starts now. You&apos;re charged or credited the difference for the rest of
              your current period today.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep current plan</AlertDialogCancel>
            <AlertDialogAction onClick={() => void confirmChange()}>Change plan</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
