import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { cn } from "@/lib/utils";
import { OrbVisual } from "./OrbVisual";
import { getPersonality, type AuraProfile, type AuraPalette } from "@/lib/aura";
import type { AudioMetrics } from "@/lib/audioBands";
import { useOrbSpin } from "@/hooks/useOrbSpin";
import type { Track } from "@/lib/tracks";
import type { SavedAura } from "@/lib/farm";
import type { BandsConfig } from "@/lib/auraBands";
import { pickAuraEffect, type AuraEffect } from "@/lib/auraEffects";
import { normalizeCoreShape, type CoreShape } from "@/lib/coreShape";
import { PlanetAura } from "./PlanetAura";
import { planetSettingsFromStyle, usesFloatingOrb, usesPlanetRenderer, vividPlanetAuraColors, vividPlanetPalette, type VisualStyle } from "@/lib/visualStyle";
import { parseCssColor } from "@/lib/cssColor";
import { AuraVisualBoundary } from "./AuraVisualBoundary";

export type AurascopeSize = "large" | "medium" | "small" | "mini";
export type AurascopeMode = "full" | "minimal" | "card" | "story";

export type AurascopeAura = {
  id?: string;
  palette: string;
  seed?: number;
  auraName?: string;
  trackTitle?: string;
  artistName?: string;
  colors?: AuraPalette;
  profile?: AuraProfile;
  isAnonymous?: boolean;
  hasVocals?: boolean;
  bands?: BandsConfig | null;
  moods?: string[];
  energy?: number;
  coreShape?: CoreShape | unknown;
  visualStyle?: VisualStyle;
};

type AudioAnalysisData = {
  analyser?: React.RefObject<AnalyserNode | null>;
  metricsRef?: React.RefObject<AudioMetrics> | React.MutableRefObject<AudioMetrics>;
};

type Props = {
  aura: AurascopeAura;
  size?: AurascopeSize;
  mode?: AurascopeMode;
  isPlaying?: boolean;
  audioAnalysisData?: AudioAnalysisData;
  showLabel?: boolean;
  showControls?: boolean;
  interactive?: boolean;
  hero?: boolean;
  /** When false, the orb renders a static frame instead of idle micro-motion. */
  animate?: boolean;
  /** Let people spin the orb by dragging sideways (with inertia) or with arrow keys. */
  spinnable?: boolean;
  /** CSS length overriding the preset size, e.g. "var(--scope)". */
  dimension?: string;
  /** Hero enclosure badge. Defaults to on for large hero scopes. */
  showInstrumentBadge?: boolean;
  className?: string;
  style?: CSSProperties;
};

const SIZE_PX: Record<AurascopeSize, number | string> = {
  large: "min(82vw, 460px)",
  medium: 240,
  small: 140,
  mini: 72,
};

// Inner orb is sized as a percentage of the lens.
const ORB_INSET: Record<AurascopeSize, string> = {
  large: "12%",
  medium: "13%",
  small: "14%",
  mini: "10%",
};

/**
 * Build the Aura → Aurascope aura adapter from a Track-shaped object.
 */
export function aurascopeAuraFromTrack(t: Track): AurascopeAura {
  return {
    id: t.id,
    palette: t.palette,
    seed: t.seed,
    hasVocals: t.hasVocals,
    bands: t.bands,
    moods: t.moods,
    energy: t.energy,
    auraName: t.auraName,
    trackTitle: t.title,
    artistName: t.artist,
    colors: t.colors,
    coreShape: normalizeCoreShape(t.coreShape),
    visualStyle: t.visualStyle,
    profile: t.colors
      ? {
          palette: t.palette,
          auraName: t.auraName,
          paletteName: t.paletteName ?? "",
          energy: t.energy,
          description: t.description,
          vibeDescription: t.vibeDescription ?? "",
          motionKeywords: t.motionKeywords ?? [],
          musicalKey: t.musicalKey ?? "",
          tonic: t.tonic,
          mode: t.mode,
          keyDetected: t.keyDetected,
          tempoBand: (t.tempoBand as "Slow" | "Mid" | "Fast") ?? "Mid",
          density: (t.density as "Sparse" | "Lush" | "Dense") ?? "Lush",
          colors: t.colors,
        }
      : undefined,
  };
}

export function aurascopeAuraFromSaved(a: SavedAura): AurascopeAura {
  return {
    id: a.id,
    palette: a.palette,
    seed: a.seed,
    hasVocals: a.hasVocals,
    bands: a.bands,
    moods: a.moodTags,
    energy: a.energyLevel,
    auraName: a.auraName,
    trackTitle: a.trackTitle,
    artistName: a.artistName,
    colors: a.colors,
    coreShape: normalizeCoreShape(a.coreShape),
    visualStyle: a.visualStyle,
  };
}

export function Aurascope(props: Props) {
  return (
    <AuraVisualBoundary label={props.aura.auraName ? `Aura of ${props.aura.auraName}` : "Aura"}>
      <AurascopeView {...props} />
    </AuraVisualBoundary>
  );
}

function AurascopeView({
  aura,
  size = "large",
  mode = "full",
  isPlaying = false,
  audioAnalysisData,
  showLabel,
  hero = false,
  interactive = false,
  animate = true,
  spinnable = false,
  dimension,
  showInstrumentBadge = true,
  className,
  style,
}: Props) {
  const personality = useMemo(() => getPersonality(aura.palette), [aura.palette]);
  const colors: AuraPalette = useMemo(() => {
    if (aura.colors) return aura.colors;
    const swatches = personality.swatches;
    return {
      primary: parseCssColor(swatches[0]) ?? "#ffc37c",
      secondary: parseCssColor(swatches[1]) ?? "#fb507d",
      accent: parseCssColor(swatches[2]) ?? "#7436b9",
      shadow: personality.atmosphere,
      glow: parseCssColor(swatches[0]) ?? "#ffc37c",
      particle: parseCssColor(swatches[1]) ?? "#fb507d",
      swatches,
    };
  }, [aura.colors, personality]);

  // One deterministic atmosphere per Aura (smoke / water / ember / lightning).
  const effect = useMemo(
    () =>
      pickAuraEffect({
        moods: aura.moods,
        energy: aura.energy ?? aura.profile?.energy,
        palette: aura.palette,
        seed: aura.seed,
      }),
    [aura.moods, aura.energy, aura.profile?.energy, aura.palette, aura.seed],
  );



  // Ensure OrbVisual uses the saved per-aura colors at every call site, not
  // just where a full AuraProfile was built. Without this, cards/story/etc.
  // fall back to the generic mood swatches.
  const effectiveProfile = useMemo<AuraProfile | undefined>(() => {
    if (aura.profile) return aura.profile;
    if (!aura.colors) return undefined;
    return { palette: aura.palette, colors: aura.colors } as AuraProfile;
  }, [aura.profile, aura.colors, aura.palette]);

  const dim = SIZE_PX[size];
  const dimCss = dimension ?? (typeof dim === "number" ? `${dim}px` : dim);
  const isCompact = size === "small" || size === "mini";
  const showGrid = mode !== "minimal" && size !== "mini";
  const showLabelResolved =
    showLabel ?? (mode === "full" || mode === "story");

  const styleVars: CSSProperties = {
    width: dimCss,
    ["--aura-primary" as string]: colors.primary,
    ["--aura-secondary" as string]: colors.secondary,
    ["--aura-accent" as string]: colors.accent,
    ["--aura-shadow" as string]: colors.shadow,
    ["--aura-glow" as string]: colors.glow,
    ["--aura-particle" as string]: colors.particle,
    ...style,
  };

  // Story mode: 9:16 frame around the lens.
  if (mode === "story") {
    return (
      <div
        className={cn(
          "relative aspect-[9/16] w-full max-w-[360px] rounded-[36px] overflow-hidden",
          "bg-gradient-to-b from-background/60 via-background/40 to-background/80",
          "ring-1 ring-foreground/10 backdrop-blur-2xl",
          className,
        )}
        style={styleVars}
      >
        <div
          className="absolute inset-0 pointer-events-none"
          style={{
            background:
              "radial-gradient(ellipse 80% 60% at 50% 30%, color-mix(in oklab, var(--aura-glow) 50%, transparent), transparent 70%)",
          }}
        />
        <div className="absolute inset-0 flex flex-col items-center justify-center px-6">
          <AurascopeLens
            size="large"
            mode="full"
            aura={{ ...aura, profile: effectiveProfile }}
            personality={personality}
            isPlaying={isPlaying}
            hero={hero}
            audioAnalysisData={audioAnalysisData}
            isCompact={false}
            showGrid
            colors={colors}
            effect={effect}
            animate={animate}
            showInstrumentBadge={showInstrumentBadge}
          />
          {showLabelResolved && <Label aura={aura} mode={mode} />}
        </div>
      </div>
    );
  }

  return (
    <div
      className={cn(
        "relative shrink-0",
        interactive && "transition-transform duration-300 hover:-translate-y-0.5",
        className,
      )}
      style={styleVars}
    >
      <AurascopeLens
        size={size}
        mode={mode}
        aura={{ ...aura, profile: effectiveProfile }}
        personality={personality}
        isPlaying={isPlaying}
        hero={hero}
        audioAnalysisData={audioAnalysisData}
        isCompact={isCompact}
        showGrid={showGrid}
        colors={colors}
        effect={effect}
        animate={animate}
        spinnable={spinnable}
        dimension={dimension}
        showInstrumentBadge={showInstrumentBadge}
      />
      {showLabelResolved && <Label aura={aura} mode={mode} />}
    </div>
  );
}

function AurascopeLens({
  size,
  mode,
  aura,
  personality,
  isPlaying,
  hero,
  audioAnalysisData,
  isCompact,
  showGrid,
  colors,
  effect,
  animate,
  spinnable = false,
  dimension,
  showInstrumentBadge = true,
}: {
  size: AurascopeSize;
  mode: AurascopeMode;
  aura: AurascopeAura;
  personality: ReturnType<typeof getPersonality>;
  isPlaying: boolean;
  hero: boolean;
  audioAnalysisData?: AudioAnalysisData;
  isCompact: boolean;
  showGrid: boolean;
  colors: AuraPalette;
  effect?: AuraEffect | null;
  animate: boolean;
  spinnable?: boolean;
  dimension?: string;
  showInstrumentBadge?: boolean;
}) {
  const dim = SIZE_PX[size];
  const dimCss = dimension ?? (typeof dim === "number" ? `${dim}px` : dim);
  const core = normalizeCoreShape(aura.coreShape);
  const planet = usesPlanetRenderer(aura.visualStyle, core);
  const floatingOrb = usesFloatingOrb(aura.visualStyle, core);
  const [coreYaw, setCoreYaw] = useState(0);
  const [corePulse, setCorePulse] = useState(0);
  const spin = useOrbSpin<HTMLDivElement>(spinnable, {
    snapToRest: core !== "sphere",
    restDeg: 0,
    onTap: () => {
      setCorePulse(1);
      window.setTimeout(() => setCorePulse(0), 220);
    },
  });
  useEffect(() => {
    const el = spin.targetRef.current;
    if (!el) return;
    const onYaw = (e: Event) => {
      const detail = (e as CustomEvent<number>).detail;
      if (typeof detail === "number") setCoreYaw(detail);
    };
    el.addEventListener("core-yaw", onYaw);
    return () => el.removeEventListener("core-yaw", onYaw);
  }, [spin.targetRef, core]);
  const radius = size === "mini" ? "rounded-[22%]" : size === "small" ? "rounded-[26%]" : "rounded-[28%]";

  if (floatingOrb) {
    const orbColors = vividPlanetAuraColors(colors, aura.visualStyle?.seed ?? aura.seed ?? 0) ?? colors;
    return (
      <div
        className="relative aspect-square w-full overflow-visible"
        style={{ width: dimCss, height: dimCss }}
        aria-label={aura.auraName ? `Aura orb of ${aura.auraName}` : "Aura orb"}
        data-core-shape={core}
        data-renderer="orb-v1"
        data-orb-float="true"
      >
        <div
          ref={spin.targetRef}
          className={cn(
            "absolute inset-[6%] rounded-full",
            spinnable &&
              "cursor-grab touch-pan-y select-none outline-hidden active:cursor-grabbing focus-visible:ring-2 focus-visible:ring-ring",
          )}
          {...(spinnable
            ? {
                tabIndex: 0,
                role: "img",
                "aria-label": "Aura orb. Drag sideways or use the left and right arrow keys to spin it.",
                "data-testid": "aura-orb-spin",
              }
            : {})}
          {...spin.handlers}
        >
          <OrbVisual
            size="100%"
            hueShift={aura.seed ?? 0}
            isPlaying={isPlaying}
            analyser={audioAnalysisData?.analyser}
            metricsRef={audioAnalysisData?.metricsRef}
            palette={aura.palette}
            profile={aura.profile ? { ...aura.profile, colors: orbColors } : { palette: aura.palette, colors: orbColors } as AuraProfile}
            particles={!isCompact}
            hero={hero}
            hasVocals={aura.hasVocals !== false}
            bands={aura.bands}
            effect={effect}
            quality={size === "large" || hero ? "high" : "low"}
            animate={animate}
            className={!animate ? "orb-static" : ""}
            coreShape={core}
            coreYaw={coreYaw}
            corePulse={corePulse}
            staticCore={size === "mini" || (!animate && size !== "large")}
          />
        </div>
      </div>
    );
  }

  if (planet) {
    const planetSettings = planetSettingsFromStyle(aura.visualStyle);
    const planetColors = planetSettings.colors ?? vividPlanetPalette(colors, aura.visualStyle?.seed ?? aura.seed ?? 0);
    return (
      <div
        className="relative aspect-square w-full overflow-visible"
        style={{ width: dimCss, height: dimCss }}
        aria-label={aura.auraName ? `Aura sphere of ${aura.auraName}` : "Aura sphere"}
        data-core-shape={core}
        data-renderer="planet-v1"
        data-planet-float="true"
      >
        <PlanetAura
          seed={aura.visualStyle?.seed ?? aura.seed ?? 0}
          colors={planetColors}
          settings={planetSettings}
          analyserRef={audioAnalysisData?.analyser}
          playing={isPlaying}
          animate={animate && size !== "mini"}
          staticPose={!animate || size === "mini"}
          size="100%"
          label={aura.auraName ? `Aura sphere of ${aura.auraName}` : "Aura sphere"}
        />
      </div>
    );
  }

  return (
    <div
      className={cn(
        "relative aspect-square w-full",
        radius,
        planet ? "overflow-visible" : "overflow-hidden",
        "aurascope-housing",
      )}
      style={{ width: dimCss, height: dimCss }}
      aria-label={aura.auraName ? `Aurascope of ${aura.auraName}` : "Aurascope"}
      data-core-shape={core}
      data-renderer={planet ? "planet-v1" : "legacy"}
    >
      {/* Outer halo tint based on aura glow */}
      <div
        className="absolute inset-0 pointer-events-none"
        aria-hidden
        style={{
          background:
            "radial-gradient(circle at 50% 50%, color-mix(in oklab, var(--aura-glow) 28%, transparent) 0%, transparent 65%)",
        }}
      />

      {/* Machined bezel separates the housing from the recessed display. */}
      <div className="aurascope-bezel pointer-events-none absolute inset-[4.5%] rounded-[26%]" aria-hidden />

      {/* Rim highlight */}
      <div
        className="absolute inset-0 pointer-events-none"
        aria-hidden
        style={{
          background:
            "radial-gradient(circle at 50% 0%, color-mix(in oklab, var(--aura-accent) 16%, transparent), transparent 55%)",
          mixBlendMode: "screen",
        }}
      />

      {/* Oscilloscope grid */}
      {showGrid && <AurascopeGrid faint={size === "small"} />}

      {/* Recessed spectral display */}
      <div
        className="aurascope-lens absolute rounded-full pointer-events-none"
        aria-hidden
        style={{
          inset: "8%",
        }}
      />

      <div
        className="pointer-events-none absolute inset-[4%] rounded-[26%]"
        aria-hidden
        style={{
          background:
            "linear-gradient(150deg, color-mix(in oklab, white 14%, transparent) 0%, transparent 18%, transparent 72%, color-mix(in oklab, var(--aura-glow) 12%, transparent) 100%)",
          mixBlendMode: "screen",
        }}
      />

      {/* Inner orb — uses existing OrbVisual */}
      <div
        ref={spin.targetRef}
        className={cn(
          "absolute rounded-full",
          spinnable &&
            "cursor-grab touch-pan-y select-none outline-hidden active:cursor-grabbing focus-visible:ring-2 focus-visible:ring-ring",
        )}
        style={{
          inset: ORB_INSET[size],
        }}
        {...(spinnable
          ? {
              tabIndex: 0,
              role: "img",
              "aria-label": "Aura orb. Drag sideways or use the left and right arrow keys to spin it.",
              "data-testid": "aura-orb-spin",
            }
          : {})}
        {...spin.handlers}
      >
        <div
          className="h-full w-full"
          style={{ transform: core === "sphere" && !planet ? "rotate(var(--spin, 0deg))" : undefined }}
        >
        {planet ? (
          <PlanetAura
            seed={aura.visualStyle?.seed ?? aura.seed ?? 0}
            colors={[
              colors.primary ?? colors.swatches?.[0] ?? "#ffc37c",
              colors.secondary ?? colors.swatches?.[1] ?? "#fb507d",
              colors.accent ?? colors.swatches?.[2] ?? "#7436b9",
            ]}
            settings={planetSettingsFromStyle(aura.visualStyle)}
            analyserRef={audioAnalysisData?.analyser}
            playing={isPlaying}
            animate={animate && size !== "mini"}
            staticPose={!animate || size === "mini"}
            size="100%"
            label={aura.auraName ? `Aura sphere of ${aura.auraName}` : "Aura sphere"}
          />
        ) : (
        <OrbVisual
          size="100%"
          hueShift={aura.seed ?? 0}
          isPlaying={isPlaying}
          analyser={audioAnalysisData?.analyser}
          metricsRef={audioAnalysisData?.metricsRef}
          palette={aura.palette}
          profile={aura.profile}
          particles={!isCompact}
          hero={hero}
          hasVocals={aura.hasVocals !== false}
          bands={aura.bands}
          effect={effect}
          quality={size === "large" || hero ? "high" : "low"}
          animate={animate}
          className={!animate ? "orb-static" : ""}
          coreShape={core}
          coreYaw={coreYaw}
          corePulse={corePulse}
          staticCore={size === "mini" || (!animate && size !== "large")}
        />
        )}
        </div>
      </div>

      {/* Subtle equator line in compact mode (suggests the oscilloscope) */}
      {isCompact && (
        <div
          className="absolute left-[10%] right-[10%] top-1/2 h-px pointer-events-none"
          aria-hidden
          style={{
            background:
              "linear-gradient(90deg, transparent, color-mix(in oklab, var(--aura-glow) 60%, transparent), transparent)",
            opacity: 0.55,
          }}
        />
      )}

      {/* Etched instrument badge, reserved for the hero enclosure. */}
      {hero && size === "large" && showInstrumentBadge && (
        <div className="absolute bottom-2.5 left-0 right-0 text-center pointer-events-none">
          <span className="text-[8.5px] font-medium uppercase tracking-[0.36em] text-foreground/45 [text-shadow:0_1px_0_var(--background)]">
            Aurascope · spectral instrument
          </span>
        </div>
      )}
    </div>
  );
}

function AurascopeGrid({ faint = false }: { faint?: boolean }) {
  const stroke = "currentColor";
  const op = faint ? 0.06 : 0.1;
  return (
    <svg
      className="absolute inset-0 w-full h-full pointer-events-none text-foreground [mask-image:radial-gradient(circle,black_18%,transparent_76%)]"
      viewBox="0 0 100 100"
      preserveAspectRatio="none"
      aria-hidden
    >
      <g stroke={stroke} strokeWidth="0.18" opacity={op} fill="none">
        {/* center cross */}
        <line x1="0" y1="50" x2="100" y2="50" />
        <line x1="50" y1="0" x2="50" y2="100" />
        {/* concentric measurement rings */}
        <circle cx="50" cy="50" r="22" />
        <circle cx="50" cy="50" r="34" />
        <circle cx="50" cy="50" r="44" />
        {Array.from({ length: 32 }, (_, i) => {
          const angle = (i / 32) * Math.PI * 2;
          const major = i % 4 === 0;
          const r1 = major ? 42 : 43.2;
          const r2 = 45;
          return (
            <line
              key={`radial-${i}`}
              x1={50 + Math.cos(angle) * r1}
              y1={50 + Math.sin(angle) * r1}
              x2={50 + Math.cos(angle) * r2}
              y2={50 + Math.sin(angle) * r2}
              opacity={major ? 0.95 : 0.48}
            />
          );
        })}
        {/* tick marks along center axes */}
        {Array.from({ length: 9 }, (_, i) => 10 + i * 10).map((x) => (
          <line key={`tx-${x}`} x1={x} y1="49" x2={x} y2="51" />
        ))}
        {Array.from({ length: 9 }, (_, i) => 10 + i * 10).map((y) => (
          <line key={`ty-${y}`} x1="49" y1={y} x2="51" y2={y} />
        ))}
      </g>
    </svg>
  );
}

function Label({ aura, mode }: { aura: AurascopeAura; mode: AurascopeMode }) {
  if (mode === "card") {
    return (
      <div className="mt-2 text-center min-w-0">
        <div className="font-display text-sm truncate text-aura-gradient">
          {aura.auraName ?? aura.trackTitle ?? "Aura"}
        </div>
      </div>
    );
  }
  return (
    <div className="mt-4 text-center min-w-0">
      <div className="font-display text-2xl sm:text-3xl tracking-tight truncate text-aura-gradient">
        {aura.auraName ?? aura.trackTitle ?? "Aura"}
      </div>
      {aura.trackTitle && aura.auraName && (
        <div className="mt-1 text-sm font-medium truncate">{aura.trackTitle}</div>
      )}
      {aura.artistName && !aura.isAnonymous && (
        <div className="text-xs text-muted-foreground truncate">{aura.artistName}</div>
      )}
    </div>
  );
}

export default Aurascope;
