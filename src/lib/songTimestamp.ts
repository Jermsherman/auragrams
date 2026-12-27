// Safe `?t=<seconds>` parsing for song deep links. Invalid, negative, and
// non-numeric values are ignored. Out-of-range values clamp to the track.

export function parseSongTimestampSeconds(raw: unknown): number | null {
  if (raw == null || raw === "") return null;
  const value = typeof raw === "number" ? raw : Number(String(raw).trim());
  if (!Number.isFinite(value) || value < 0) return null;
  return value;
}

export function clampSongTimestamp(
  seconds: number,
  durationSec: number | null | undefined,
): number {
  if (!Number.isFinite(seconds) || seconds < 0) return 0;
  if (durationSec == null || !Number.isFinite(durationSec) || durationSec <= 0) {
    return seconds;
  }
  return Math.min(seconds, durationSec);
}

/** Parse then clamp. Returns null when the query value should be ignored. */
export function resolveSongTimestamp(
  raw: unknown,
  durationSec?: number | null,
): number | null {
  const parsed = parseSongTimestampSeconds(raw);
  if (parsed == null) return null;
  return clampSongTimestamp(parsed, durationSec);
}

export function formatSongClock(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
  const whole = Math.floor(seconds);
  const m = Math.floor(whole / 60);
  const s = whole % 60;
  return `${m}:${s.toString().padStart(2, "0")}`;
}

export function songTimestampShareSeconds(seconds: number): number {
  if (!Number.isFinite(seconds) || seconds < 0) return 0;
  return Math.floor(seconds);
}
