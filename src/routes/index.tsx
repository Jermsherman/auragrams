import { createFileRoute, Link, useHydrated, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Nav } from "@/components/Nav";
import { Footer } from "@/components/Footer";
import { Aurascope } from "@/components/Aurascope";
import { AuraAtmosphere } from "@/components/AuraAtmosphere";
import { RecentAurasShelf } from "@/components/RecentAurasShelf";
import { CommandHome } from "@/components/CommandHome";
import { LandingArtistPreview } from "@/components/LandingArtistPreview";
import { ArrowRight, UploadCloud } from "lucide-react";

import { FaqPreview } from "@/components/FaqPreview";
import { useAuth } from "@/hooks/useAuth";
import {
  LANDING_FREE_NOTE,
  LANDING_HEADLINE,
  LANDING_HEADLINE_ACCENT,
  LANDING_PRIMARY_CTA,
  LANDING_RIGHTS_NOTE,
  LANDING_SIGNIN_CTA,
  LANDING_STEPS,
  LANDING_SUBHEAD,
} from "@/lib/landingCopy";
import {
  SHOWCASE_AURAS,
  pickRandomShowcase,
  pickContrastingShowcase,
  type ShowcaseAura,
} from "@/lib/showcaseAuras";
import { CORE_SHAPE_LABELS, type CoreShape } from "@/lib/coreShape";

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
  const [heroOrbSize, setHeroOrbSize] = useState("248px");
  useEffect(() => {
    setShowcase(pickRandomShowcase());
    setReduceMotion(prefersReducedMotion());
    const updateOrb = () => {
      const w = window.innerWidth;
      if (w >= 1024) setHeroOrbSize(`${Math.min(Math.round(w * 0.34), 420)}px`);
      else if (w >= 640) setHeroOrbSize(`${Math.min(Math.round(w * 0.46), 280)}px`);
      else setHeroOrbSize(`${Math.min(Math.round(w * 0.68), 268)}px`);
    };
    updateOrb();
    window.addEventListener("resize", updateOrb);
    return () => window.removeEventListener("resize", updateOrb);
  }, []);
  const contrasting = pickContrastingShowcase(showcase.id);

  useEffect(() => {
    if (reduceMotion) return;
    const t = window.setInterval(() => {
      setShowcase((cur) => {
        const i = SHOWCASE_AURAS.findIndex((s) => s.id === cur.id);
        return SHOWCASE_AURAS[(i + 1) % SHOWCASE_AURAS.length];
      });
    }, 7000);
    return () => window.clearInterval(t);
  }, [reduceMotion]);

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
          <div className="pointer-events-none absolute inset-x-0 top-0 h-[28rem] opacity-80" aria-hidden>
            <div
              className="absolute left-1/2 top-8 h-72 w-72 -translate-x-1/2 rounded-full blur-3xl lg:left-[68%] lg:h-[28rem] lg:w-[28rem]"
              style={{ background: "radial-gradient(circle, oklch(0.72 0.2 310 / 0.45), transparent 70%)" }}
            />
          </div>
          <div className="relative mx-auto grid max-w-6xl items-center gap-4 px-5 pb-10 pt-2 sm:px-8 sm:pb-16 sm:pt-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] lg:gap-10 lg:pt-8">
            <div className="order-1 grid place-items-center lg:order-2">
              <div className="relative grid place-items-center">
                <div
                  className="absolute inset-[-12%] -z-10 rounded-full blur-3xl"
                  style={{ background: "radial-gradient(circle, color-mix(in oklab, var(--aura-pink) 55%, transparent), transparent 68%)" }}
                />
                <Aurascope
                  key={showcase.id}
                  aura={{
                    palette: showcase.palette,
                    colors: showcase.colors,
                    seed: showcase.seed,
                    auraName: showcase.trackTitle,
                    moods: showcase.moodTags,
                    coreShape: "sphere",
                  }}
                  size="large"
                  mode="full"
                  hero
                  animate={!reduceMotion}
                  spinnable
                  showInstrumentBadge={false}
                  showLabel={false}
                  dimension={heroOrbSize}
                />
              </div>
              <p className="mt-2 text-center text-xs text-muted-foreground">
                Sample look · {showcase.trackTitle}
              </p>
            </div>

            <div className="order-2 flex flex-col items-center text-center lg:order-1 lg:items-start lg:text-left animate-fade-up">
              <h1 className="font-display text-[2.2rem] leading-[1.05] font-semibold tracking-tight sm:text-5xl lg:text-6xl">
                {LANDING_HEADLINE}{" "}
                <span className="text-aura-gradient-live">{LANDING_HEADLINE_ACCENT}</span>
              </h1>
              <p className="mt-3 max-w-md text-base leading-relaxed text-muted-foreground sm:text-lg">
                {LANDING_SUBHEAD}
              </p>
              <div className="mt-5 flex w-full max-w-md flex-col items-center gap-3 lg:items-start">
                <Link
                  to="/create"
                  className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-full bg-aura-gradient px-6 text-sm font-medium text-primary-foreground shadow-[0_0_50px_-10px_oklch(0.7_0.2_310/0.9)] sm:w-auto"
                >
                  {LANDING_PRIMARY_CTA} <ArrowRight className="h-4 w-4" />
                </Link>
                <p className="text-sm text-muted-foreground">
                  Already have an account?{" "}
                  <Link to="/auth" search={{ mode: "signin" }} className="text-foreground underline-offset-4 hover:underline">
                    {LANDING_SIGNIN_CTA}
                  </Link>
                </p>
              </div>
              <p className="mt-3 text-[11px] uppercase tracking-[0.22em] text-muted-foreground/80">
                {LANDING_FREE_NOTE}
              </p>
              <HeroDropZone />
            </div>
          </div>
        </section>

        <RecentAurasShelf />

        {!signedIn && (
          <>
            <section
              id="what-is-an-aura"
              className="mx-auto max-w-6xl px-5 pb-14 sm:px-8 sm:pb-20 scroll-mt-24"
            >
              <div className="relative overflow-hidden rounded-3xl glass-hero hairline-aura p-6 sm:p-11">
                <div className="mx-auto max-w-2xl text-center">
                  <h2 className="font-display text-3xl tracking-tight sm:text-4xl">
                    What is an <span className="text-aura-gradient">Aura?</span>
                  </h2>
                  <p className="mt-4 text-muted-foreground">
                    An Aura is the visual for one song. It takes color and motion from the recording,
                    then you choose the moods, core shape, and artist note people see.
                  </p>
                </div>

                <div className="mt-10 grid items-center gap-10 md:grid-cols-2">
                  <div className="grid place-items-center">
                    <Aurascope
                      aura={{
                        palette: contrasting.palette,
                        colors: contrasting.colors,
                        seed: contrasting.seed,
                        auraName: contrasting.trackTitle,
                        moods: contrasting.moodTags,
                        coreShape: "sphere",
                      }}
                      size="medium"
                      mode="full"
                      hero
                      animate={!reduceMotion}
                      showInstrumentBadge={false}
                      showLabel={false}
                      dimension="min(70vw, 240px)"
                    />
                  </div>

                  <div className="space-y-5">
                    <div>
                      <div className="text-[10px] uppercase tracking-[0.32em] text-muted-foreground">
                        Sample song
                      </div>
                      <div className="mt-1 font-display text-xl text-aura-gradient">
                        {contrasting.trackTitle}
                      </div>
                    </div>

                    <div>
                      <div className="mb-2 text-[10px] uppercase tracking-[0.28em] text-muted-foreground">
                        Moods
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {contrasting.moodTags.map((tag) => (
                          <span
                            key={tag}
                            className="inline-flex h-7 items-center rounded-full glass px-3 text-xs text-foreground/85"
                          >
                            {tag}
                          </span>
                        ))}
                      </div>
                    </div>

                    <p className="text-sm text-foreground/80">
                      Track details such as tempo and key stay separate from Aura style and the
                      artist note.
                    </p>
                  </div>
                </div>
              </div>
            </section>

            <section className="mx-auto max-w-6xl px-5 pb-14 sm:px-8 sm:pb-20">
              <h2 className="text-center font-display text-3xl tracking-tight sm:text-4xl">
                Choose a core shape
              </h2>
              <p className="mx-auto mt-3 max-w-xl text-center text-sm text-muted-foreground">
                Sphere, heart, or cube. The shape is part of Aura style, and you can change it later.
              </p>
              <div className="mt-8 grid grid-cols-3 gap-3 sm:gap-5">
                {(["sphere", "heart", "cube"] as CoreShape[]).map((shape, i) => {
                  const sample = SHOWCASE_AURAS[i % SHOWCASE_AURAS.length];
                  return (
                    <div
                      key={shape}
                      className="relative overflow-hidden rounded-3xl glass-hero px-2 py-5 text-center sm:p-6"
                    >
                      <div className="relative grid place-items-center">
                        <Aurascope
                          aura={{
                            palette: sample.palette,
                            colors: sample.colors,
                            seed: sample.seed + i,
                            auraName: CORE_SHAPE_LABELS[shape],
                            moods: sample.moodTags,
                            coreShape: shape,
                          }}
                          size="small"
                          mode="full"
                          animate={!reduceMotion}
                          showLabel={false}
                          dimension="min(28vw, 148px)"
                        />
                      </div>
                      <p className="relative mt-3 font-display text-sm sm:text-base">{CORE_SHAPE_LABELS[shape]}</p>
                    </div>
                  );
                })}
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

            <section className="mx-auto max-w-5xl px-5 pb-14 sm:px-8 sm:pb-20">
              <div className="relative overflow-hidden rounded-3xl glass-hero p-6 sm:p-11">
                <div
                  className="absolute -right-20 -top-20 h-72 w-72 rounded-full opacity-40 blur-3xl"
                  style={{ background: "radial-gradient(circle, oklch(0.7 0.22 310 / 0.6), transparent 70%)" }}
                />
                <div className="relative grid items-center gap-8 lg:grid-cols-[minmax(0,1fr)_280px]">
                  <div>
                    <div className="inline-flex h-7 items-center gap-2 rounded-full glass px-3 text-[10px] uppercase tracking-[0.28em] text-muted-foreground">
                      Artist page
                    </div>
                    <h2 className="mt-4 font-display text-3xl tracking-tight sm:text-4xl">
                      One artist page with{" "}
                      <span className="text-aura-gradient">songs people can play.</span>
                    </h2>
                    <p className="mt-3 max-w-xl text-muted-foreground">
                      An AuraLink is your public artist page. Put playable songs next to Spotify, Apple
                      Music, and the rest of your links, then share one page from a bio, story, or DM.
                    </p>
                    <ul className="mt-6 grid max-w-xl gap-2.5 text-sm text-foreground/85 sm:grid-cols-2">
                      <li className="flex gap-2"><span className="text-aura-gradient">›</span> Play a song on the page.</li>
                      <li className="flex gap-2"><span className="text-aura-gradient">›</span> Add streaming and social links.</li>
                      <li className="flex gap-2"><span className="text-aura-gradient">›</span> Copy a song link or share the artist page.</li>
                      <li className="flex gap-2"><span className="text-aura-gradient">›</span> Save artwork for a post or story.</li>
                    </ul>
                    <Link
                      to="/create"
                      className="mt-8 inline-flex h-12 items-center gap-2 rounded-full bg-aura-gradient px-6 text-sm font-medium text-primary-foreground shadow-[0_0_50px_-10px_oklch(0.7_0.2_310/0.9)]"
                    >
                      Start with a song <ArrowRight className="h-4 w-4" />
                    </Link>
                  </div>
                  <LandingArtistPreview animate={!reduceMotion} />
                </div>
              </div>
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
                  <Link
                    to="/create"
                    className="inline-flex h-12 items-center justify-center gap-2 rounded-full bg-aura-gradient px-7 text-sm font-medium text-primary-foreground shadow-[0_0_50px_-10px_oklch(0.7_0.2_310/0.9)]"
                  >
                    {LANDING_PRIMARY_CTA} <ArrowRight className="h-4 w-4" />
                  </Link>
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

function HeroDropZone() {
  const navigate = useNavigate();
  const [drag, setDrag] = useState(false);

  const hand = async (f: File | undefined | null) => {
    if (!f) return;
    if (!f.type.startsWith("audio/") && !/\.(mp3|wav|m4a|aac|ogg|webm|flac)$/i.test(f.name)) {
      return;
    }
    const { setLandingFile } = await import("@/lib/landingHandoff");
    setLandingFile(f);
    navigate({ to: "/create" });
  };

  return (
    <label
      onDragOver={(e) => {
        e.preventDefault();
        setDrag(true);
      }}
      onDragLeave={() => setDrag(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDrag(false);
        hand(e.dataTransfer.files?.[0]);
      }}
      className={`mt-4 flex w-full max-w-md cursor-pointer items-center gap-3 rounded-2xl px-4 py-3 text-left transition-all glass press-depth ${
        drag ? "scale-[1.01] ring-2 ring-primary/70 shadow-[0_0_54px_-20px_var(--aura-pink)]" : "hover:border-foreground/20"
      }`}
    >
      <input
        type="file"
        accept="audio/*,.mp3,.wav,.m4a,.aac,.ogg,.webm,.flac"
        className="hidden"
        onChange={(e) => hand(e.target.files?.[0])}
      />
      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full glass">
        <UploadCloud className="h-4 w-4 text-foreground/85" />
      </span>
      <span className="min-w-0">
        <span className="block text-sm text-foreground/90">Or drop a track here</span>
        <span className="mt-0.5 block text-[11px] leading-relaxed text-muted-foreground">
          {LANDING_RIGHTS_NOTE} MP3, WAV, M4A, AAC, OGG, WEBM, or FLAC · 100 MB max
        </span>
      </span>
    </label>
  );
}
