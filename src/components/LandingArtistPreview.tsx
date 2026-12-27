import { PlanetAura } from "@/components/PlanetAura";
import { AuraVisualBoundary } from "@/components/AuraVisualBoundary";
import { PLANET_LOOKS } from "@/lib/planetAura";
import { SHOWCASE_AURAS } from "@/lib/showcaseAuras";

/** Honest sample of a public artist page, built from curated showcase looks. */
export function LandingArtistPreview({ animate = true }: { animate?: boolean }) {
  const featured = SHOWCASE_AURAS[0];
  const next = SHOWCASE_AURAS[2] ?? SHOWCASE_AURAS[1];
  const featuredLook = PLANET_LOOKS[0];
  const nextLook = PLANET_LOOKS[1];

  return (
    <div
      className="mx-auto w-full max-w-[280px] overflow-hidden rounded-[28px] border border-white/10 bg-[#0c0914] shadow-[0_0_80px_-24px_oklch(0.7_0.2_310/0.8)]"
      aria-label="Sample artist page preview"
    >
      <div className="px-5 pb-5 pt-6 text-center">
        <p className="text-[10px] uppercase tracking-[0.28em] text-muted-foreground">Sample artist page</p>
        <div className="mt-4 grid place-items-center">
          <AuraVisualBoundary label={featured.trackTitle}>
            <PlanetAura
              seed={featuredLook.seed}
              colors={featuredLook.colors}
              settings={featuredLook.settings}
              animate={animate}
              size={132}
              label={featured.trackTitle}
              deferUntilVisible
            />
          </AuraVisualBoundary>
        </div>
        <h3 className="mt-3 font-display text-xl">{featured.trackTitle}</h3>
        <p className="mt-1 text-xs text-muted-foreground">Playable song · artist note nearby</p>
        <div className="mt-4 space-y-2">
          {["Spotify", "Apple Music", "Instagram"].map((label) => (
            <div
              key={label}
              className="flex h-10 items-center justify-center rounded-full glass text-xs text-foreground/85"
            >
              {label}
            </div>
          ))}
        </div>
        <div className="mt-4 flex items-center gap-3 rounded-2xl glass px-3 py-2 text-left">
          <AuraVisualBoundary label={next.trackTitle}>
            <PlanetAura
              seed={nextLook.seed}
              colors={nextLook.colors}
              settings={nextLook.settings}
              animate={animate}
              size={56}
              label={next.trackTitle}
              deferUntilVisible
            />
          </AuraVisualBoundary>
          <div className="min-w-0">
            <p className="truncate text-sm">{next.trackTitle}</p>
            <p className="text-[11px] text-muted-foreground">Next song on the page</p>
          </div>
        </div>
      </div>
    </div>
  );
}
