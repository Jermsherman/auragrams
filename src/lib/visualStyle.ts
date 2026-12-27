/** Versioned Aura artwork. Missing version always means the legacy renderer. */

import { normalizeCoreShape, type CoreShape } from "./coreShape";
import {
  DEFAULT_PLANET_SETTINGS,
  PLANET_LOOKS,
  normalizePlanetSettings,
  type PlanetAuraSettings,
} from "./planetAura";
import type { AuraPalette } from "./aura";
import { parseCssColor } from "./cssColor";

export const PLANET_RENDERER_VERSION = "planet-v1" as const;
export const ORB_RENDERER_VERSION = "orb-v1" as const;

export type VisualStyle = {
  version?: string;
  renderer?: string;
  seed?: number;
  palette?: string;
  coreShape?: CoreShape;
  surface?: PlanetAuraSettings["surface"];
  ring?: PlanetAuraSettings["ring"];
  glow?: PlanetAuraSettings["glow"];
  motion?: PlanetAuraSettings["motion"];
  react?: PlanetAuraSettings["react"];
  colors?: PlanetAuraSettings["colors"];
  textureScale?: number;
  contrast?: number;
  textureShift?: number;
  ringColor?: string;
  ringTilt?: number;
  ringWidth?: number;
  ringDistance?: number;
  glowColor?: string;
  glowIntensity?: number;
  spinSpeed?: number;
  spinDirection?: 1 | -1;
  planetScale?: number;
};

export type ArtworkBackup = {
  coreShape: CoreShape;
  visualStyle?: VisualStyle;
};

export function isPlanetVersion(value: unknown): boolean {
  return value === PLANET_RENDERER_VERSION;
}

export function isOrbVersion(value: unknown): boolean {
  return value === ORB_RENDERER_VERSION;
}

/** Heart and cube always stay on the existing shape path. */
export function usesPlanetRenderer(
  style: VisualStyle | null | undefined,
  coreShape?: unknown,
): boolean {
  const core = normalizeCoreShape(coreShape ?? style?.coreShape);
  if (core === "heart" || core === "cube") return false;
  if (!style) return false;
  return isPlanetVersion(style.version) || isPlanetVersion(style.renderer);
}

export function planetSettingsFromStyle(style: VisualStyle | null | undefined): PlanetAuraSettings {
  return normalizePlanetSettings(style ?? DEFAULT_PLANET_SETTINGS);
}

export function defaultPlanetVisualStyle(opts: {
  seed: number;
  palette?: string;
  coreShape?: unknown;
  settings?: PlanetAuraSettings;
}): VisualStyle {
  const settings = normalizePlanetSettings(opts.settings ?? DEFAULT_PLANET_SETTINGS);
  return {
    version: PLANET_RENDERER_VERSION,
    renderer: PLANET_RENDERER_VERSION,
    seed: opts.seed,
    palette: opts.palette,
    coreShape: normalizeCoreShape(opts.coreShape ?? "sphere"),
    ...planetStyleFields(settings),
  };
}

export function defaultOrbVisualStyle(opts: {
  seed: number;
  palette?: string;
  coreShape?: unknown;
  settings?: PlanetAuraSettings;
}): VisualStyle {
  const settings = normalizePlanetSettings(opts.settings ?? DEFAULT_PLANET_SETTINGS);
  return {
    version: ORB_RENDERER_VERSION,
    renderer: ORB_RENDERER_VERSION,
    seed: opts.seed,
    palette: opts.palette,
    coreShape: normalizeCoreShape(opts.coreShape ?? "sphere"),
    ...planetStyleFields(settings),
  };
}

function planetStyleFields(settings: PlanetAuraSettings): Partial<VisualStyle> {
  return {
    surface: settings.surface,
    ring: settings.ring,
    glow: settings.glow,
    motion: settings.motion,
    react: { ...settings.react },
    ...(settings.colors ? { colors: [...settings.colors] as [string, string, string] } : {}),
    textureScale: settings.textureScale,
    contrast: settings.contrast,
    textureShift: settings.textureShift,
    ...(settings.ringColor ? { ringColor: settings.ringColor } : {}),
    ringTilt: settings.ringTilt,
    ringWidth: settings.ringWidth,
    ringDistance: settings.ringDistance,
    ...(settings.glowColor ? { glowColor: settings.glowColor } : {}),
    glowIntensity: settings.glowIntensity,
    spinSpeed: settings.spinSpeed,
    spinDirection: settings.spinDirection,
    planetScale: settings.planetScale,
  };
}

export function lookNameFor(style: VisualStyle | null | undefined, coreShape?: unknown): string {
  const core = normalizeCoreShape(coreShape ?? style?.coreShape);
  if (core === "heart") return "Heart";
  if (core === "cube") return "Cube";
  return usesPlanetRenderer(style, core) ? "Planet" : "Orb";
}

/**
 * Read a stored visual style. Unknown or missing versions stay undefined so a
 * view or resave cannot restyle earlier work.
 */
export function readVisualStyle(input: unknown): VisualStyle | undefined {
  if (!input || typeof input !== "object") return undefined;
  const raw = input as Record<string, unknown>;
  const nested = raw.visualStyle && typeof raw.visualStyle === "object" ? (raw.visualStyle as Record<string, unknown>) : raw;
  const version = nested.version ?? nested.renderer;
  if (!isPlanetVersion(version) && !isOrbVersion(version)) return undefined;
  const settings = normalizePlanetSettings(nested);
  const chosen = isOrbVersion(version) ? ORB_RENDERER_VERSION : PLANET_RENDERER_VERSION;
  return {
    version: chosen,
    renderer: chosen,
    seed: typeof nested.seed === "number" && Number.isFinite(nested.seed) ? nested.seed : undefined,
    palette: typeof nested.palette === "string" ? nested.palette : undefined,
    coreShape: normalizeCoreShape(nested.coreShape),
    ...planetStyleFields(settings),
  };
}

/** Keep a revert snapshot only when the stored Core and style are usable. */
export function readArtworkBackup(input: unknown): ArtworkBackup | undefined {
  if (!input || typeof input !== "object") return undefined;
  const raw = input as Record<string, unknown>;
  return {
    coreShape: normalizeCoreShape(raw.coreShape),
    visualStyle: readVisualStyle(raw.visualStyle),
  };
}

/** Fields an older client still needs in order to draw or fall back. */
export function legacyClientArtwork(input: {
  palette?: string;
  seed?: number;
  colors?: unknown;
  coreShape?: unknown;
  visualStyle?: VisualStyle;
}): { palette: string; seed: number; coreShape: CoreShape; colors: unknown } {
  return {
    palette: input.palette ?? input.visualStyle?.palette ?? "amethyst",
    seed: input.seed ?? input.visualStyle?.seed ?? 0,
    coreShape: normalizeCoreShape(input.coreShape ?? input.visualStyle?.coreShape),
    colors: input.colors ?? null,
  };
}

function hexSaturation(hex: string): number {
  const parsed = parseCssColor(hex);
  if (!parsed) return 0;
  const raw = parsed.slice(1);
  const r = parseInt(raw.slice(0, 2), 16) / 255;
  const g = parseInt(raw.slice(2, 4), 16) / 255;
  const b = parseInt(raw.slice(4, 6), 16) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  if (max === 0) return 0;
  return (max - min) / max;
}

function boostHex(hex: string, minSat: number): string {
  const parsed = parseCssColor(hex);
  if (!parsed) return "#ffc37c";
  const raw = parsed.slice(1);
  let r = parseInt(raw.slice(0, 2), 16) / 255;
  let g = parseInt(raw.slice(2, 4), 16) / 255;
  let b = parseInt(raw.slice(4, 6), 16) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const sat = max === 0 ? 0 : (max - min) / max;
  if (sat >= minSat || max === 0) return hex.startsWith("#") ? hex : `#${raw}`;
  const mid = (max + min) / 2;
  const scale = minSat / Math.max(sat, 0.001);
  const lift = (channel: number) => Math.max(0, Math.min(1, mid + (channel - mid) * scale));
  r = lift(r);
  g = lift(g);
  b = lift(b);
  const to = (channel: number) => Math.round(Math.max(0, Math.min(1, channel)) * 255).toString(16).padStart(2, "0");
  return `#${to(r)}${to(g)}${to(b)}`;
}

export function usesFloatingOrb(style: VisualStyle | null | undefined, coreShape?: unknown): boolean {
  const core = normalizeCoreShape(coreShape ?? style?.coreShape);
  if (core !== "sphere") return false;
  if (!style) return false;
  return isOrbVersion(style.version) || isOrbVersion(style.renderer);
}

/**
 * Planet-v1 needs a vivid triad. Songs with no moods currently save the gray
 * neutral palette, which paints a dull planet. Lift that palette for the
 * planet renderer only; legacy orbs keep the saved colors.
 */
export function vividPlanetPalette(
  colors:
    | (Pick<AuraPalette, "primary" | "secondary" | "accent"> & { swatches?: string[] })
    | null
    | undefined,
  seed: number,
): [string, string, string] {
  const fallback = PLANET_LOOKS[Math.abs(seed) % PLANET_LOOKS.length] ?? PLANET_LOOKS[0];
  const primary = parseCssColor(colors?.primary) ?? parseCssColor(colors?.swatches?.[0]) ?? fallback.colors[0];
  const secondary = parseCssColor(colors?.secondary) ?? parseCssColor(colors?.swatches?.[1]) ?? fallback.colors[1];
  const accent = parseCssColor(colors?.accent) ?? parseCssColor(colors?.swatches?.[2]) ?? fallback.colors[2];
  const avg = (hexSaturation(primary) + hexSaturation(secondary) + hexSaturation(accent)) / 3;
  if (!Number.isFinite(avg) || avg < 0.28) {
    return [...fallback.colors];
  }
  return [boostHex(primary, 0.42), boostHex(secondary, 0.42), boostHex(accent, 0.42)];
}

export function vividPlanetAuraColors(
  colors: AuraPalette | null | undefined,
  seed: number,
): AuraPalette | undefined {
  if (!colors) return colors ?? undefined;
  const [primary, secondary, accent] = vividPlanetPalette(colors, seed);
  return {
    ...colors,
    primary,
    secondary,
    accent,
    glow: primary,
    particle: secondary,
    swatches: [primary, secondary, accent, ...(colors.swatches ?? []).slice(3)],
  };
}

export function visualStylePayload(style: VisualStyle | undefined): Record<string, unknown> {
  if (!style) return {};
  const version = style.version ?? style.renderer;
  if (!isPlanetVersion(version) && !isOrbVersion(version)) return {};
  const settings = planetSettingsFromStyle(style);
  const chosen = isOrbVersion(version) ? ORB_RENDERER_VERSION : PLANET_RENDERER_VERSION;
  return {
    version: chosen,
    renderer: chosen,
    ...planetStyleFields(settings),
  };
}
