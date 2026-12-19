// Moments of a song worth jumping to, read from its real loudness contour.
// Anything flat, ambiguous, too short or doubled up is left out — an empty
// list is a valid answer.

import { findLiftDetail } from "./audioSignature";

export type SongMoment = { id: "lift" | "loudest"; label: string; atSec: number };

export type MomentSource = {
  levels: number[];
  durationSec: number;
  liftAtSec: number | null;
};

const LOUD_WINDOW_SEC = 10;
const MIN_DURATION_SEC = 45;

/** The loudest sustained stretch: where it starts, or null when none stands out. */
export function findLoudestStretch(levels: number[], durationSec: number): number | null {
  const n = levels.length;
  if (n < 16 || !(durationSec >= MIN_DURATION_SEC)) return null;
  const w = Math.max(3, Math.round((LOUD_WINDOW_SEC / durationSec) * n));
  if (n < w * 3) return null;
  const prefix = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) prefix[i + 1] = (prefix[i] ?? 0) + (levels[i] ?? 0) / 255;
  const avg = (from: number) => ((prefix[from + w] ?? 0) - (prefix[from] ?? 0)) / w;
  const overall = (prefix[n] ?? 0) / n;
  let best = 0;
  let bestAvg = -1;
  for (let i = 0; i + w <= n; i++) {
    const a = avg(i);
    if (a > bestAvg) {
      bestAvg = a;
      best = i;
    }
  }
  // Flat song: its loudest stretch is barely louder than the rest.
  if (bestAvg < 0.55 || bestAvg - overall < 0.08) return null;
  // The whole stretch that stays about that loud, so it starts where the
  // section starts rather than somewhere in its middle.
  let from = best;
  while (from > 0 && avg(from - 1) >= bestAvg - 0.03) from--;
  let to = best;
  while (to + 1 + w <= n && avg(to + 1) >= bestAvg - 0.03) to++;
  // Ambiguous: a separate stretch elsewhere is just as loud.
  let rival = 0;
  for (let i = 0; i + w <= n; i++) {
    if (i + w <= from || i >= to + w) rival = Math.max(rival, avg(i));
  }
  if (bestAvg - rival < 0.015) return null;
  return Math.round((from / n) * durationSec * 10) / 10;
}

export function songMoments(src: MomentSource | null | undefined): SongMoment[] {
  if (!src || !Array.isArray(src.levels) || !(src.durationSec > 0)) return [];
  const out: SongMoment[] = [];
  const detail = findLiftDetail(src.levels, src.durationSec);
  // The stored lift is used only while the contour still backs it clearly.
  const lift =
    src.liftAtSec != null && detail && detail.rival < detail.gain * 0.85 ? src.liftAtSec : null;
  if (lift != null && lift < src.durationSec - 3) {
    out.push({ id: "lift", label: "Biggest lift", atSec: lift });
  }
  const loud = findLoudestStretch(src.levels, src.durationSec);
  if (loud != null) {
    // A lift that leads straight into the loudest stretch is the same moment.
    const sameMoment = lift != null && lift > loud - 5 && lift < loud + LOUD_WINDOW_SEC;
    if (!sameMoment) out.push({ id: "loudest", label: "Loudest stretch", atSec: loud });
  }
  return out.sort((a, b) => a.atSec - b.atSec);
}
