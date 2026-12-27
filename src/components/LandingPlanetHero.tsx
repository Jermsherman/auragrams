import { PlanetAura } from "@/components/PlanetAura";
import { AuraVisualBoundary } from "@/components/AuraVisualBoundary";
import { PLANET_LOOKS } from "@/lib/planetAura";
import { LANDING_ORB_HINT } from "@/lib/landingCopy";

export function LandingPlanetHero({
  animate,
  size,
}: {
  animate: boolean;
  size: string;
}) {
  const look = PLANET_LOOKS[0];
  return (
    <div className="flex w-full flex-col items-center">
      <div className="relative grid place-items-center">
        <div
          className="absolute inset-[-12%] -z-10 rounded-full blur-3xl"
          style={{
            background:
              "radial-gradient(circle, color-mix(in oklab, var(--aura-pink) 55%, transparent), transparent 68%)",
          }}
        />
        <AuraVisualBoundary label={`${look.label} Aura`}>
          <PlanetAura
            seed={look.seed}
            colors={look.colors}
            settings={look.settings}
            animate={animate}
            size={size}
            label={`${look.label} Aura`}
          />
        </AuraVisualBoundary>
      </div>
      <p className="mt-2 text-center text-xs text-muted-foreground">{LANDING_ORB_HINT}</p>
    </div>
  );
}
