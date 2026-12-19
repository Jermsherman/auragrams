import { createFileRoute, Link, useHydrated } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Check, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Nav } from "@/components/Nav";
import { Footer } from "@/components/Footer";
import { useAuth } from "@/hooks/useAuth";
import { usePlan } from "@/hooks/usePlan";
import { onCheckoutCompleted, openPlanCheckout } from "@/lib/paddle";
import { getPaddleEnvironment } from "@/lib/paddle";
import { closePendingCheckout } from "@/lib/payments.functions";
import { supabase } from "@/integrations/supabase/client";
import {
  PLANS,
  PLAN_LIMITS,
  PLAN_ORDER,
  priceIdFor,
  type BillingInterval,
  type PlanId,
} from "@/lib/plans";

const TITLE = "Auragram pricing — Free, Pro $9 and Studio $24";
const DESCRIPTION =
  "Start free with 3 Auras and an AuraLink. Pro is $9 a month and Studio is $24 a month, with two months or more free when you pay yearly.";

export const Route = createFileRoute("/pricing")({
  head: () => ({
    meta: [
      { title: TITLE },
      { name: "description", content: DESCRIPTION },
      { property: "og:title", content: TITLE },
      { property: "og:description", content: DESCRIPTION },
      { property: "og:type", content: "website" },
      { property: "og:url", content: "https://auragrams.lovable.app/pricing" },
      { name: "twitter:card", content: "summary" },
    ],
    links: [{ rel: "canonical", href: "https://auragrams.lovable.app/pricing" }],
  }),
  component: PricingPage,
});

const count = (n: number | null, one: string, many: string) =>
  n === null ? `Unlimited ${many}` : `${n} ${n === 1 ? one : many}`;

function featuresFor(plan: PlanId): string[] {
  const l = PLAN_LIMITS[plan];
  return [
    count(l.auras, "saved Aura", "saved Auras"),
    count(l.auralinks, "AuraLink", "AuraLinks"),
    plan === "free" ? '"Made with Auragram" badge on your AuraLink' : "Remove the Auragram badge",
    l.insights_days === null
      ? "Insights for all time"
      : `Insights for the last ${l.insights_days} days`,
    `${l.assistant_daily} assistant messages a day`,
    count(l.artist_profiles, "artist identity", "artist identities"),
    ...(plan === "pro" ? ["New promote tools as they launch"] : []),
    ...(plan === "studio" ? ["First access to new tools, plus Studio-only tools"] : []),
  ];
}

const COMING_SOON = [
  "Fan email capture",
  "Release countdown pages",
  "Vertical video export",
  "Release planner",
  "Split sheets",
];

function PricingPage() {
  const hydrated = useHydrated();
  const { user } = useAuth();
  const { billingPlan: currentPlan, usage, error: planError, refresh } = usePlan();
  useEffect(
    () =>
      onCheckoutCompleted(() => {
        void refresh();
      }),
    [refresh],
  );
  const [interval, setInterval] = useState<BillingInterval>("month");
  const [opening, setOpening] = useState<PlanId | null>(null);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const [closing, setClosing] = useState(false);
  const closeCheckout = useServerFn(closePendingCheckout);
  const signedIn = hydrated && !!user;

  const start = async (plan: Exclude<PlanId, "free">) => {
    if (!user || !usage || planError || opening) return;
    setOpening(plan);
    setCheckoutError(null);
    try {
      await openPlanCheckout({
        priceId: priceIdFor(plan, interval),
        userId: user.id,
        email: user.email,
      });
    } catch (error) {
      console.error(error);
      toast.error(
        error instanceof Error ? error.message : "Checkout couldn't open. Please try again.",
      );
      setCheckoutError(
        error instanceof Error ? error.message : "Checkout couldn't open. Please try again.",
      );
    } finally {
      setOpening(null);
    }
  };

  return (
    <div className="min-h-screen flex flex-col">
      <Nav />
      <main className="flex-1 mx-auto w-full max-w-6xl px-5 sm:px-8 py-10 sm:py-16 pb-28 sm:pb-20">
        <div className="text-center max-w-2xl mx-auto">
          <h1 className="font-display text-4xl sm:text-5xl font-semibold tracking-tight">
            One price for the parts of music you{" "}
            <span className="text-aura-gradient">don&apos;t want to do.</span>
          </h1>
          <p className="mt-4 text-sm sm:text-base text-muted-foreground">
            Start free. Upgrade when you release more. Cancel any time and keep everything
            you&apos;ve made.
          </p>
          <div
            role="group"
            aria-label="Billing period"
            className="mt-7 inline-flex rounded-full glass p-1"
          >
            {(["month", "year"] as const).map((v) => (
              <button
                key={v}
                type="button"
                aria-pressed={interval === v}
                onClick={() => setInterval(v)}
                className={`min-h-11 rounded-full px-5 text-sm transition-colors ${interval === v ? "bg-foreground text-background" : "text-muted-foreground hover:text-foreground"}`}
              >
                {v === "month" ? "Monthly" : "Yearly"}
              </button>
            ))}
          </div>
          <p className="mt-2 text-xs text-muted-foreground">
            Yearly saves $29 on Pro and $89 on Studio.
          </p>
        </div>

        <div className="mt-10 grid gap-5 md:grid-cols-3">
          {PLAN_ORDER.map((id) => {
            const p = PLANS[id];
            const isCurrent = signedIn && !!usage && currentPlan === id;
            const highlight = id === "pro";
            return (
              <section
                key={id}
                aria-labelledby={`plan-${id}`}
                className={`rounded-3xl p-6 sm:p-7 flex flex-col ${highlight ? "glass-hero hairline-aura" : "glass-card"}`}
              >
                <div className="flex items-center justify-between gap-2">
                  <h2 id={`plan-${id}`} className="font-display text-2xl">
                    {p.name}
                  </h2>
                  {isCurrent && (
                    <span className="rounded-full border border-border/70 px-2.5 py-1 text-[10px] uppercase tracking-[0.2em] text-muted-foreground">
                      Your plan
                    </span>
                  )}
                </div>
                <p className="mt-1 text-sm text-muted-foreground">{p.tagline}</p>
                <div className="mt-5 flex items-end gap-1.5">
                  <span className="font-display text-4xl">
                    ${id === "free" ? 0 : interval === "month" ? p.monthly : p.yearly}
                  </span>
                  <span className="pb-1 text-sm text-muted-foreground">
                    {id === "free" ? "forever" : interval === "month" ? "/ month" : "/ year"}
                  </span>
                </div>
                <ul className="mt-6 space-y-2.5 text-sm flex-1">
                  {featuresFor(id).map((f) => (
                    <li key={f} className="grid grid-cols-[auto_minmax(0,1fr)] gap-2.5">
                      <Check className="mt-0.5 h-4 w-4 text-primary shrink-0" />
                      <span className="text-foreground/90">{f}</span>
                    </li>
                  ))}
                </ul>
                <div className="mt-7">
                  {id === "free" ? (
                    <Link
                      to={signedIn ? "/" : "/create"}
                      className="inline-flex w-full min-h-12 items-center justify-center rounded-full glass-strong px-5 text-sm font-medium"
                    >
                      {signedIn ? "Go to Auragram" : "Start free"}
                    </Link>
                  ) : !signedIn ? (
                    <Link
                      to="/auth"
                      search={{ mode: "signup", redirect: "/pricing" }}
                      className="inline-flex w-full min-h-12 items-center justify-center rounded-full bg-aura-gradient px-5 text-sm font-medium text-primary-foreground press-depth"
                    >
                      Choose {p.name}
                    </Link>
                  ) : !usage || planError ? (
                    <button
                      type="button"
                      disabled={!planError}
                      onClick={() => void refresh()}
                      className="inline-flex w-full min-h-12 items-center justify-center rounded-full glass-strong px-5 text-sm disabled:opacity-60"
                    >
                      {planError ? "Retry loading plan" : "Loading your plan…"}
                    </button>
                  ) : currentPlan !== "free" ? (
                    <Link
                      to="/billing"
                      className="inline-flex w-full min-h-12 items-center justify-center rounded-full glass-strong px-5 text-sm font-medium"
                    >
                      {isCurrent ? "Manage plan" : `Switch to ${p.name}`}
                    </Link>
                  ) : (
                    <button
                      type="button"
                      disabled={opening !== null}
                      onClick={() => void start(id)}
                      className="inline-flex w-full min-h-12 items-center justify-center gap-2 rounded-full bg-aura-gradient px-5 text-sm font-medium text-primary-foreground press-depth disabled:opacity-60"
                    >
                      {opening === id && <Loader2 className="h-4 w-4 animate-spin" />}
                      Choose {p.name}
                    </button>
                  )}
                </div>
              </section>
            );
          })}
        </div>

        {checkoutError && (
          <div className="mt-5 text-center text-sm" role="alert">
            <p>{checkoutError}</p>
            <button
              type="button"
              disabled={closing}
              className="mt-2 min-h-11 underline disabled:opacity-60"
              onClick={async () => {
                setClosing(true);
                try {
                  const { data } = await supabase.auth.getSession();
                  if (!data.session) return;
                  const result = await closeCheckout({
                    data: { environment: getPaddleEnvironment() },
                    headers: { Authorization: `Bearer ${data.session.access_token}` },
                  });
                  if (!result.ok) setCheckoutError(result.error);
                  else {
                    setCheckoutError(null);
                    toast.success("Pending checkout closed. You can choose a plan now.");
                  }
                } finally {
                  setClosing(false);
                }
              }}
            >
              {closing ? "Closing checkout…" : "Close pending checkout"}
            </button>
          </div>
        )}
        <p className="mt-6 text-center text-xs text-muted-foreground">
          Free for everyone: trying an Aura without an account, sharing, every AuraLink theme,
          Discover, follows, reactions and comments.
        </p>

        <section
          aria-labelledby="coming-soon"
          className="mt-14 mx-auto max-w-3xl glass-card rounded-3xl p-6 sm:p-8 text-center"
        >
          <h2 id="coming-soon" className="font-display text-xl">
            Coming soon for Pro and Studio
          </h2>
          <p className="mt-2 text-sm text-muted-foreground">
            These are being built and are not part of any plan yet. We don&apos;t promise dates.
          </p>
          <ul className="mt-5 flex flex-wrap justify-center gap-2">
            {COMING_SOON.map((c) => (
              <li
                key={c}
                className="rounded-full border border-border/60 px-3.5 py-1.5 text-xs text-foreground/80"
              >
                {c}
              </li>
            ))}
          </ul>
        </section>
      </main>
      <Footer />
    </div>
  );
}
