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
};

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
    settings: { surface: "marbled", ring: "orbit", glow: "ember", motion: "steady", react: { ...DEFAULT_REACTIONS } },
  },
  {
    id: "glacier",
    label: "Glacier",
    seed: 78,
    colors: ["#d7f4ff", "#5bb8e8", "#3a4d9a"],
    settings: { surface: "glassy", ring: "orbit", glow: "aurora", motion: "calm", react: { ...DEFAULT_REACTIONS } },
  },
  {
    id: "violet",
    label: "Violet",
    seed: 19,
    colors: ["#e4c8ff", "#9b6bff", "#3d2a78"],
    settings: { surface: "smoky", ring: "dust", glow: "haze", motion: "lively", react: { ...DEFAULT_REACTIONS } },
  },
];

const clamp01 = (n: number) => Math.max(0, Math.min(1, n));

function oneOf<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return typeof value === "string" && (allowed as readonly string[]).includes(value) ? (value as T) : fallback;
}

export function normalizePlanetSettings(input: unknown): PlanetAuraSettings {
  const raw = input && typeof input === "object" ? (input as Partial<PlanetAuraSettings>) : {};
  const react = raw.react && typeof raw.react === "object" ? raw.react : DEFAULT_REACTIONS;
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
  };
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
