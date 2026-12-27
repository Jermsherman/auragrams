/** Artist-chosen Aura core. Missing or unknown values always read as sphere. */

export const CORE_SHAPES = ["sphere", "heart", "cube"] as const;

export type CoreShape = (typeof CORE_SHAPES)[number];

export const DEFAULT_CORE_SHAPE: CoreShape = "sphere";

export const CORE_SHAPE_LABELS: Record<CoreShape, string> = {
  sphere: "Sphere",
  heart: "Heart",
  cube: "Cube",
};

/** Resting yaw in radians. Heart faces forward; Cube shows three faces. */
export const CORE_REST_YAW: Record<CoreShape, number> = {
  sphere: 0,
  heart: 0,
  cube: Math.PI / 5.2,
};

/** Resting pitch in radians. Cube uses an isometric-style tilt. */
export const CORE_REST_PITCH: Record<CoreShape, number> = {
  sphere: 0,
  heart: 0.08,
  cube: -0.42,
};

export function isCoreShape(value: unknown): value is CoreShape {
  return value === "sphere" || value === "heart" || value === "cube";
}

/** Normalize any persisted or draft value. Missing, legacy, and invalid → sphere. */
export function normalizeCoreShape(value: unknown): CoreShape {
  if (typeof value !== "string") return DEFAULT_CORE_SHAPE;
  const key = value.trim().toLowerCase();
  return isCoreShape(key) ? key : DEFAULT_CORE_SHAPE;
}

/** Read coreShape from a Track, SavedAura, or cloud JSON blob. */
export function readCoreShape(source: unknown): CoreShape {
  if (!source || typeof source !== "object") return DEFAULT_CORE_SHAPE;
  const obj = source as Record<string, unknown>;
  if ("coreShape" in obj) return normalizeCoreShape(obj.coreShape);
  const visual = obj.visual_style;
  if (visual && typeof visual === "object" && "coreShape" in (visual as object)) {
    return normalizeCoreShape((visual as { coreShape?: unknown }).coreShape);
  }
  const extra = obj.extra;
  if (extra && typeof extra === "object" && "coreShape" in (extra as object)) {
    return normalizeCoreShape((extra as { coreShape?: unknown }).coreShape);
  }
  return DEFAULT_CORE_SHAPE;
}

export function coreShapeLabel(value: unknown): string {
  return CORE_SHAPE_LABELS[normalizeCoreShape(value)];
}
