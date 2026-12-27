/** Serializable sphere-only Aura layers. New finishes can be added to these unions later. */

export const SURFACE_FINISHES = ["marbled", "glassy", "smoky"] as const;
export const RING_STYLES = ["off", "orbit", "dust"] as const;
export const GLOW_STYLES = ["haze", "aurora", "ember"] as const;
export const MOTION_LEVELS = ["calm", "steady", "lively"] as const;

export type SurfaceFinish = (typeof SURFACE_FINISHES)[number];
export type RingStyle = (typeof RING_STYLES)[number];
export type GlowStyle = (typeof GLOW_STYLES)[number];
export type MotionLevel = (typeof MOTION_LEVELS)[number];

export type PlanetReactions = {
  bass: number;
  mids: number;
  highs: number;
  attacks: number;
  waveform: number;
};

export type PlanetAuraSettings = {
  surface: SurfaceFinish;
  ring: RingStyle;
  glow: GlowStyle;
  motion: MotionLevel;
  react: PlanetReactions;
  /** Artist colors. Absent means the song palette. */
  colors?: [string, string, string];
  textureScale: number;
  contrast: number;
  textureShift: number;
  ringColor?: string;
  ringTilt: number;
  ringWidth: number;
  ringDistance: number;
  glowColor?: string;
  glowIntensity: number;
  spinSpeed: number;
  spinDirection: 1 | -1;
  planetScale: number;
};

export const DEFAULT_REACTIONS: PlanetReactions = {
  bass: 1,
  mids: 1,
  highs: 1,
  attacks: 1,
  waveform: 1,
};

export const REACTION_STEPS = [
  { id: "off", label: "Off", value: 0 },
  { id: "subtle", label: "Subtle", value: 0.35 },
  { id: "normal", label: "Normal", value: 0.7 },
  { id: "bold", label: "Bold", value: 1 },
] as const;

export const DEFAULT_PLANET_SETTINGS: PlanetAuraSettings = {
  surface: "marbled",
  ring: "orbit",
  glow: "haze",
  motion: "steady",
  react: { ...DEFAULT_REACTIONS },
  textureScale: 1,
  contrast: 1,
  textureShift: 0,
  ringTilt: -0.345,
  ringWidth: 1,
  ringDistance: 1,
  glowIntensity: 1,
  spinSpeed: 1,
  spinDirection: 1,
  planetScale: 1,
};

export const PLANET_RANGES = {
  textureScale: { min: 0.55, max: 1.8 },
  contrast: { min: 0.55, max: 1.7 },
  textureShift: { min: 0, max: 999 },
  ringTilt: { min: -1.1, max: 0.4 },
  ringWidth: { min: 0.4, max: 2.2 },
  ringDistance: { min: 0.78, max: 1.18 },
  glowIntensity: { min: 0.2, max: 1.8 },
  spinSpeed: { min: 0, max: 2.2 },
  planetScale: { min: 0.72, max: 1.06 },
} as const;

export type PlanetLook = {
  id: string;
  label: string;
  seed: number;
  colors: [string, string, string];
  settings: PlanetAuraSettings;
};

export const PLANET_LOOKS: PlanetLook[] = [
  {
    id: "sunset",
    label: "Sunset",
    seed: 41,
    colors: ["#ffc37c", "#fb507d", "#7436b9"],
    settings: { ...DEFAULT_PLANET_SETTINGS, surface: "marbled", ring: "orbit", glow: "ember", motion: "steady", react: { ...DEFAULT_REACTIONS } },
  },
  {
    id: "glacier",
    label: "Glacier",
    seed: 78,
    colors: ["#d7f4ff", "#5bb8e8", "#3a4d9a"],
    settings: { ...DEFAULT_PLANET_SETTINGS, surface: "glassy", ring: "orbit", glow: "aurora", motion: "calm", react: { ...DEFAULT_REACTIONS } },
  },
  {
    id: "violet",
    label: "Violet",
    seed: 19,
    colors: ["#e4c8ff", "#9b6bff", "#3d2a78"],
    settings: { ...DEFAULT_PLANET_SETTINGS, surface: "smoky", ring: "dust", glow: "haze", motion: "lively", react: { ...DEFAULT_REACTIONS } },
  },
];

const clamp01 = (n: number) => (Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : 1);

function clampRange(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(max, value));
}

export function normalizeHex(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const raw = value.trim();
  const hex = raw.startsWith("#") ? raw.slice(1) : raw;
  if (!/^[0-9a-fA-F]{6}$/.test(hex)) return undefined;
  return `#${hex.toLowerCase()}`;
}

function normalizeColors(value: unknown): [string, string, string] | undefined {
  if (!Array.isArray(value) || value.length < 3) return undefined;
  const a = normalizeHex(value[0]);
  const b = normalizeHex(value[1]);
  const c = normalizeHex(value[2]);
  if (!a || !b || !c) return undefined;
  return [a, b, c];
}

function oneOf<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return typeof value === "string" && (allowed as readonly string[]).includes(value) ? (value as T) : fallback;
}

export function normalizePlanetSettings(input: unknown): PlanetAuraSettings {
  const raw = input && typeof input === "object" ? (input as Partial<PlanetAuraSettings> & Record<string, unknown>) : {};
  const react = raw.react && typeof raw.react === "object" ? raw.react : DEFAULT_REACTIONS;
  const colors = normalizeColors(raw.colors);
  const ringColor = normalizeHex(raw.ringColor);
  const glowColor = normalizeHex(raw.glowColor);
  const shift = clampRange(
    raw.textureShift,
    PLANET_RANGES.textureShift.min,
    PLANET_RANGES.textureShift.max,
    DEFAULT_PLANET_SETTINGS.textureShift,
  );
  return {
    surface: oneOf(raw.surface, SURFACE_FINISHES, DEFAULT_PLANET_SETTINGS.surface),
    ring: oneOf(raw.ring, RING_STYLES, DEFAULT_PLANET_SETTINGS.ring),
    glow: oneOf(raw.glow, GLOW_STYLES, DEFAULT_PLANET_SETTINGS.glow),
    motion: oneOf(raw.motion, MOTION_LEVELS, DEFAULT_PLANET_SETTINGS.motion),
    react: {
      bass: clamp01(typeof react.bass === "number" ? react.bass : 1),
      mids: clamp01(typeof react.mids === "number" ? react.mids : 1),
      highs: clamp01(typeof react.highs === "number" ? react.highs : 1),
      attacks: clamp01(typeof react.attacks === "number" ? react.attacks : 1),
      waveform: clamp01(typeof react.waveform === "number" ? react.waveform : 1),
    },
    ...(colors ? { colors } : {}),
    textureScale: clampRange(raw.textureScale, PLANET_RANGES.textureScale.min, PLANET_RANGES.textureScale.max, 1),
    contrast: clampRange(raw.contrast, PLANET_RANGES.contrast.min, PLANET_RANGES.contrast.max, 1),
    textureShift: Math.round(shift),
    ...(ringColor ? { ringColor } : {}),
    ringTilt: clampRange(raw.ringTilt, PLANET_RANGES.ringTilt.min, PLANET_RANGES.ringTilt.max, DEFAULT_PLANET_SETTINGS.ringTilt),
    ringWidth: clampRange(raw.ringWidth, PLANET_RANGES.ringWidth.min, PLANET_RANGES.ringWidth.max, 1),
    ringDistance: clampRange(raw.ringDistance, PLANET_RANGES.ringDistance.min, PLANET_RANGES.ringDistance.max, 1),
    ...(glowColor ? { glowColor } : {}),
    glowIntensity: clampRange(raw.glowIntensity, PLANET_RANGES.glowIntensity.min, PLANET_RANGES.glowIntensity.max, 1),
    spinSpeed: clampRange(raw.spinSpeed, PLANET_RANGES.spinSpeed.min, PLANET_RANGES.spinSpeed.max, 1),
    spinDirection: raw.spinDirection === -1 ? -1 : 1,
    planetScale: clampRange(raw.planetScale, PLANET_RANGES.planetScale.min, PLANET_RANGES.planetScale.max, 1),
  };
}

export function planetTextureKey(settings: PlanetAuraSettings): string {
  return [
    settings.surface,
    settings.textureScale,
    settings.contrast,
    settings.textureShift,
    settings.colors?.join(",") ?? "",
  ].join("|");
}

export function serializePlanetSettings(settings: PlanetAuraSettings): string {
  return JSON.stringify(normalizePlanetSettings(settings));
}

export function motionScale(motion: MotionLevel): number {
  if (motion === "calm") return 0.45;
  if (motion === "lively") return 1.35;
  return 1;
}

export function idleTurnSpeed(motion: MotionLevel): number {
  if (motion === "calm") return 0.012;
  if (motion === "lively") return 0.038;
  return 0.022;
}
