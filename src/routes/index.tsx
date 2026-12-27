import { createFileRoute, Link, useHydrated } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Nav } from "@/components/Nav";
import { Footer } from "@/components/Footer";
import { AuraAtmosphere } from "@/components/AuraAtmosphere";
import { RecentAurasShelf } from "@/components/RecentAurasShelf";
import { CommandHome } from "@/components/CommandHome";
import { LandingArtistPreview } from "@/components/LandingArtistPreview";
import { LandingPlanetHero } from "@/components/LandingPlanetHero";
import { LandingUpload } from "@/components/LandingUpload";
import { PlanetAura } from "@/components/PlanetAura";
import { ArrowRight } from "lucide-react";

import { FaqPreview } from "@/components/FaqPreview";
import { useAuth } from "@/hooks/useAuth";
import { flags } from "@/lib/featureFlags";
import {
  LANDING_FREE_NOTE,
  LANDING_HEADLINE,
  LANDING_HEADLINE_ACCENT,
  LANDING_PRIMARY_CTA,
  LANDING_SIGNIN_CTA,
  LANDING_STEPS,
  LANDING_SUBHEAD,
} from "@/lib/landingCopy";
import { SHOWCASE_AURAS, pickRandomShowcase, type ShowcaseAura } from "@/lib/showcaseAuras";
import { PLANET_LOOKS } from "@/lib/planetAura";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Auragram — Turn a song into a living Aura" },
      {
        name: "description",
        content:
          "Upload a song, get a living Aura that moves with the music, and share the song or your artist page.",
      },
      { property: "og:title", content: "Auragram — Turn a song into a living Aura" },
      {
        property: "og:description",
        content:
          "Upload a song, shape its Aura, and share a playable song page or artist page.",
      },
      { property: "og:url", content: "https://auragrams.lovable.app/" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
    links: [{ rel: "canonical", href: "https://auragrams.lovable.app/" }],
  }),
  component: Index,
});

function prefersReducedMotion() {
  if (typeof window === "undefined" || !window.matchMedia) return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function Index() {
  const { user, profile } = useAuth();
  const hydrated = useHydrated();
  const signedIn = hydrated && !!user;

  const [showcase, setShowcase] = useState<ShowcaseAura>(SHOWCASE_AURAS[0]);
  const [reduceMotion, setReduceMotion] = useState(false);
  const [heroOrbSize, setHeroOrbSize] = useState("200px");
  useEffect(() => {
    setShowcase(pickRandomShowcase());
    setReduceMotion(prefersReducedMotion());
    const updateOrb = () => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      if (w >= 1024) setHeroOrbSize(`${Math.min(Math.round(w * 0.32), 400)}px`);
      else if (h <= 600) setHeroOrbSize(`${Math.min(Math.round(w * 0.5), 156)}px`);
      else if (h <= 860) setHeroOrbSize(`${Math.min(Math.round(w * 0.52), 196)}px`);
      else setHeroOrbSize(`${Math.min(Math.round(w * 0.56), 220)}px`);
    };
    updateOrb();
    window.addEventListener("resize", updateOrb);
    return () => window.removeEventListener("resize", updateOrb);
  }, []);

  return (
    <div className="min-h-screen flex flex-col overflow-x-clip">
      <Nav />
      <main className="relative z-10 flex-1">
        {signedIn && (
          <section className="relative overflow-hidden">
            <AuraAtmosphere personality={showcase.palette} />
            <CommandHome name={profile?.display_name ?? profile?.username ?? null} />
          </section>
        )}

        <section className={signedIn ? "hidden" : "relative overflow-hidden"}>
          <AuraAtmosphere personality={showcase.palette} />
          <div className="pointer-events-none absolute inset-x-0 top-0 h-[22rem] opacity-80" aria-hidden>
            <div
              className="absolute left-1/2 top-6 h-56 w-56 -translate-x-1/2 rounded-full blur-3xl lg:left-[68%] lg:h-[28rem] lg:w-[28rem]"
              style={{ background: "radial-gradient(circle, oklch(0.72 0.2 310 / 0.45), transparent 70%)" }}
            />
          </div>
          <div className="relative mx-auto grid max-w-6xl items-center gap-3 px-5 pb-8 pt-1 sm:px-8 sm:pb-16 sm:pt-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] lg:gap-10 lg:pt-8">
            <div className="order-1 grid place-items-center lg:order-2">
              <LandingPlanetHero animate={!reduceMotion} size={heroOrbSize} />
            </div>

            <div className="order-2 flex flex-col items-center text-center lg:order-1 lg:items-start lg:text-left animate-fade-up">
              <h1 className="font-display text-[1.85rem] leading-[1.05] font-semibold tracking-tight sm:text-5xl lg:text-6xl">
                {LANDING_HEADLINE}{" "}
                <span className="text-aura-gradient-live">{LANDING_HEADLINE_ACCENT}</span>
              </h1>
              <p className="mt-2 max-w-md text-sm leading-relaxed text-muted-foreground sm:text-lg">
                {LANDING_SUBHEAD}
              </p>
              <div className="mt-4 flex w-full max-w-md flex-col items-center gap-2 lg:items-start">
                <LandingUpload />
                <p className="text-sm text-muted-foreground">
                  Already have an account?{" "}
                  <Link to="/auth" search={{ mode: "signin" }} className="text-foreground underline-offset-4 hover:underline">
                    {LANDING_SIGNIN_CTA}
                  </Link>
                </p>
              </div>
              <p className="mt-2 text-[11px] uppercase tracking-[0.22em] text-muted-foreground/80">
                {LANDING_FREE_NOTE}
              </p>
            </div>
          </div>
        </section>

        <RecentAurasShelf />

        {!signedIn && (
          <>
            <section className="mx-auto max-w-6xl px-5 pb-14 sm:px-8 sm:pb-20">
              <h2 className="text-center font-display text-3xl tracking-tight sm:text-4xl">
                Try a few looks
              </h2>
              <p className="mx-auto mt-3 max-w-xl text-center text-sm text-muted-foreground">
                Spin a finish, then upload a song to make one from your own recording.
              </p>
              <div className="mt-8 grid grid-cols-3 gap-3 sm:gap-5">
                {PLANET_LOOKS.map((look) => (
                  <div
                    key={look.id}
                    className="relative overflow-hidden rounded-3xl glass-hero px-2 py-5 text-center sm:p-6"
                  >
                    <div className="relative grid place-items-center">
                      <PlanetAura
                        seed={look.seed}
                        colors={look.colors}
                        settings={look.settings}
                        animate={!reduceMotion}
                        size="min(28vw, 148px)"
                        label={`${look.label} look`}
                        deferUntilVisible
                      />
                    </div>
                    <p className="relative mt-3 font-display text-sm sm:text-base">{look.label}</p>
                  </div>
                ))}
              </div>
            </section>

            <section className="mx-auto max-w-5xl px-5 pb-14 sm:px-8 sm:pb-20">
              <div className="relative overflow-hidden rounded-3xl glass-hero p-6 sm:p-11">
                <div
                  className="absolute -right-20 -top-20 h-72 w-72 rounded-full opacity-40 blur-3xl"
                  style={{ background: "radial-gradient(circle, oklch(0.7 0.22 310 / 0.6), transparent 70%)" }}
                />
                <div className="relative grid items-center gap-8 lg:grid-cols-[minmax(0,1fr)_280px]">
                  <div>
                    <div className="inline-flex h-7 items-center gap-2 rounded-full glass px-3 text-[10px] uppercase tracking-[0.28em] text-muted-foreground">
                      Sample artist page
                    </div>
                    <h2 className="mt-4 font-display text-3xl tracking-tight sm:text-4xl">
                      See what a fan can{" "}
                      <span className="text-aura-gradient">open and play.</span>
                    </h2>
                    <p className="mt-3 max-w-xl text-muted-foreground">
                      An artist page holds playable songs, a personal note, and the links you choose.
                      Audio starts only when someone presses Play.
                    </p>
                    {flags.enableSampleArtistPage ? (
                      <Link
                        to="/sample"
                        className="mt-8 inline-flex h-12 items-center gap-2 rounded-full bg-aura-gradient px-6 text-sm font-medium text-primary-foreground shadow-[0_0_50px_-10px_oklch(0.7_0.2_310/0.9)]"
                      >
                        View a sample artist page <ArrowRight className="h-4 w-4" />
                      </Link>
                    ) : (
                      <p className="mt-6 text-sm text-muted-foreground">
                        A working sample page will open here once authorized tracks are ready.
                      </p>
                    )}
                  </div>
                  <LandingArtistPreview animate={!reduceMotion} />
                </div>
              </div>
            </section>

            <section id="how-it-works" className="mx-auto max-w-6xl px-5 py-14 sm:px-8 sm:py-20">
              <h2 className="text-center font-display text-3xl tracking-tight sm:text-4xl">
                How it works
              </h2>
              <div className="mt-9 grid gap-5 sm:grid-cols-3">
                {LANDING_STEPS.map((s) => (
                  <div
                    key={s.n}
                    className="glass-card rounded-2xl p-6 transition-colors hover:border-foreground/15 sm:p-7"
                  >
                    <div className="font-display text-sm tracking-[0.3em] text-aura-gradient">{s.n}</div>
                    <h3 className="mt-3 font-display text-xl">{s.t}</h3>
                    <p className="mt-2 text-sm text-muted-foreground">{s.d}</p>
                  </div>
                ))}
              </div>
              <p className="mt-8 text-center text-sm text-muted-foreground">
                Preview one Aura without an account. Sign in when you want to save it.
              </p>
            </section>

            <FaqPreview />

            <section className="relative">
              <div className="relative mx-auto max-w-4xl px-5 py-16 text-center sm:px-8 sm:py-20">
                <h2 className="font-display text-3xl tracking-tight sm:text-4xl">
                  Hear the song. See the Aura.
                </h2>
                <p className="mx-auto mt-3 max-w-md text-sm text-muted-foreground">
                  Upload a track and preview the visual before you make an account.
                </p>
                <div className="mt-7 flex justify-center">
                  <button
                    type="button"
                    onClick={() => document.querySelector<HTMLButtonElement>("[data-testid=landing-upload]")?.click()}
                    className="inline-flex h-12 items-center justify-center gap-2 rounded-full bg-aura-gradient px-7 text-sm font-medium text-primary-foreground shadow-[0_0_50px_-10px_oklch(0.7_0.2_310/0.9)]"
                  >
                    {LANDING_PRIMARY_CTA} <ArrowRight className="h-4 w-4" />
                  </button>
                </div>
              </div>
            </section>
          </>
        )}
      </main>
      <Footer />
    </div>
  );
}
