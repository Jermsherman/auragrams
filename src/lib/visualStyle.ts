/** Versioned Aura artwork. Missing version always means the legacy renderer. */

import { normalizeCoreShape, type CoreShape } from "./coreShape";
import {
  DEFAULT_PLANET_SETTINGS,
  normalizePlanetSettings,
  type PlanetAuraSettings,
} from "./planetAura";

export const PLANET_RENDERER_VERSION = "planet-v1" as const;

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
};

export type ArtworkBackup = {
  coreShape: CoreShape;
  visualStyle?: VisualStyle;
};

export function isPlanetVersion(value: unknown): boolean {
  return value === PLANET_RENDERER_VERSION;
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
    surface: settings.surface,
    ring: settings.ring,
    glow: settings.glow,
    motion: settings.motion,
    react: { ...settings.react },
  };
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
  if (!isPlanetVersion(version)) return undefined;
  const settings = normalizePlanetSettings(nested);
  return {
    version: PLANET_RENDERER_VERSION,
    renderer: PLANET_RENDERER_VERSION,
    seed: typeof nested.seed === "number" ? nested.seed : undefined,
    palette: typeof nested.palette === "string" ? nested.palette : undefined,
    coreShape: normalizeCoreShape(nested.coreShape),
    surface: settings.surface,
    ring: settings.ring,
    glow: settings.glow,
    motion: settings.motion,
    react: { ...settings.react },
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

export function visualStylePayload(style: VisualStyle | undefined): Record<string, unknown> {
  if (!style || !usesPlanetRenderer(style, style.coreShape)) return {};
  const settings = planetSettingsFromStyle(style);
  return {
    version: PLANET_RENDERER_VERSION,
    renderer: PLANET_RENDERER_VERSION,
    surface: settings.surface,
    ring: settings.ring,
    glow: settings.glow,
    motion: settings.motion,
    react: { ...settings.react },
  };
}
