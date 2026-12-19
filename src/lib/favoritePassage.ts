// A listener's favourite passage of a song, kept on this device only.

export type Passage = { start: number; end: number };

export const PASSAGE_SECONDS = 15;
const KEY = (auraId: string) => `auragram:passage:${auraId}`;
const round = (v: number) => Math.round(v * 100) / 100;

/** The passage that starts at the playhead, fitted inside the track. */
export function passageAt(playhead: number, duration: number): Passage | null {
  if (!Number.isFinite(duration) || duration <= 0) return null;
  const length = Math.min(PASSAGE_SECONDS, duration);
  const start = Math.min(Math.max(0, Number.isFinite(playhead) ? playhead : 0), duration - length);
  return { start: round(start), end: round(start + length) };
}

/** Where a looping passage should send playback, or null to carry on. */
export function loopJump(time: number, passage: Passage): number | null {
  return time >= passage.end - 0.02 && time < passage.end + 0.75 ? passage.start : null;
}

/** True when a seek lands outside the passage, which ends its loop but keeps the pin. */
export function leavesPassage(time: number, passage: Passage): boolean {
  return time < passage.start - 0.05 || time >= passage.end;
}

function valid(p: unknown): p is Passage {
  if (!p || typeof p !== "object") return false;
  const o = p as Record<string, unknown>;
  return (
    typeof o.start === "number" &&
    typeof o.end === "number" &&
    Number.isFinite(o.start) &&
    Number.isFinite(o.end) &&
    o.start >= 0 &&
    o.end > o.start
  );
}

export function loadPassage(auraId: string): Passage | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(KEY(auraId));
    const p: unknown = raw ? JSON.parse(raw) : null;
    return valid(p) ? { start: p.start, end: p.end } : null;
  } catch {
    return null;
  }
}

export function savePassage(auraId: string, passage: Passage) {
  try {
    localStorage.setItem(KEY(auraId), JSON.stringify(passage));
  } catch {
    /* storage unavailable */
  }
}

export function clearPassage(auraId: string) {
  try {
    localStorage.removeItem(KEY(auraId));
  } catch {
    /* storage unavailable */
  }
}
