import { useEffect, useState } from "react";
import { PlanetAura } from "@/components/PlanetAura";
import { startDemoTone, type DemoTone } from "@/lib/demoTone";
import {
  PLANET_LOOKS,
  type PlanetAuraSettings,
  type PlanetLook,
} from "@/lib/planetAura";
import { LANDING_ORB_HINT, LANDING_PLAY_SAMPLE } from "@/lib/landingCopy";

function Chip({
  active,
  children,
  onClick,
}: {
  active: boolean;
  children: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`inline-flex h-9 items-center rounded-full px-3 text-xs transition-colors ${
        active ? "bg-foreground text-background" : "glass text-foreground/85 hover:border-foreground/20"
      }`}
    >
      {children}
    </button>
  );
}

export function LandingPlanetHero({
  animate,
  size,
}: {
  animate: boolean;
  size: string;
}) {
  const [look, setLook] = useState<PlanetLook>(PLANET_LOOKS[0]);
  const [settings, setSettings] = useState<PlanetAuraSettings>(PLANET_LOOKS[0].settings);
  const [playing, setPlaying] = useState(false);
  const [analyser, setAnalyser] = useState<AnalyserNode | null>(null);
  const [tone, setTone] = useState<DemoTone | null>(null);

  useEffect(() => () => tone?.stop(), [tone]);

  const applyLook = (next: PlanetLook) => {
    setLook(next);
    setSettings({ ...next.settings, react: { ...next.settings.react } });
  };

  const toggleSample = () => {
    if (playing) {
      tone?.stop();
      setTone(null);
      setAnalyser(null);
      setPlaying(false);
      return;
    }
    const next = startDemoTone();
    if (!next) return;
    setTone(next);
    setAnalyser(next.analyser);
    setPlaying(true);
  };

  return (
    <div className="flex w-full flex-col items-center">
      <div className="relative grid place-items-center">
        <div
          className="absolute inset-[-18%] -z-10 rounded-full blur-3xl"
          style={{
            background:
              "radial-gradient(circle, color-mix(in oklab, var(--aura-pink) 55%, transparent), transparent 68%)",
          }}
        />
        <PlanetAura
          seed={look.seed}
          colors={look.colors}
          settings={settings}
          analyser={analyser}
          playing={playing}
          animate={animate}
          size={size}
          label={`${look.label} Aura`}
        />
      </div>
      <p className="mt-3 text-center text-xs text-muted-foreground">{LANDING_ORB_HINT}</p>
      <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
        <button
          type="button"
          onClick={toggleSample}
          className="inline-flex h-9 items-center rounded-full glass px-3 text-xs text-foreground/90"
        >
          {playing ? "Stop sample" : LANDING_PLAY_SAMPLE}
        </button>
        {PLANET_LOOKS.map((item) => (
          <Chip key={item.id} active={look.id === item.id} onClick={() => applyLook(item)}>
            {item.label}
          </Chip>
        ))}
      </div>
      <div className="mt-3 flex max-w-md flex-wrap items-center justify-center gap-2">
        {(["marbled", "glassy", "smoky"] as const).map((surface) => (
          <Chip
            key={surface}
            active={settings.surface === surface}
            onClick={() => setSettings((cur) => ({ ...cur, surface }))}
          >
            {surface[0].toUpperCase() + surface.slice(1)}
          </Chip>
        ))}
        {(["off", "orbit", "dust"] as const).map((ring) => (
          <Chip
            key={ring}
            active={settings.ring === ring}
            onClick={() => setSettings((cur) => ({ ...cur, ring }))}
          >
            {ring === "off" ? "No ring" : ring[0].toUpperCase() + ring.slice(1)}
          </Chip>
        ))}
      </div>
    </div>
  );
}
