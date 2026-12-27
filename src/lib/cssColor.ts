/** Convert CSS colors to `#rrggbb`. Invalid channels never become NaN hex. */

const HEX = /^#?[0-9a-fA-F]{3}$|^#?[0-9a-fA-F]{6}$|^#?[0-9a-fA-F]{8}$/;

function clampByte(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(255, Math.round(n)));
}

function toHex(r: number, g: number, b: number): string {
  return `#${[r, g, b].map((c) => clampByte(c).toString(16).padStart(2, "0")).join("")}`;
}

function expandShortHex(raw: string): string {
  if (raw.length !== 3) return raw;
  return raw.split("").map((c) => c + c).join("");
}

function srgbEncode(channel: number): number {
  const x = Math.max(0, Math.min(1, channel));
  return x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055;
}

function oklchToHex(L: number, C: number, h: number): string | undefined {
  if (![L, C, h].every((n) => Number.isFinite(n))) return undefined;
  const lightness = L > 1 ? L / 100 : L;
  const hue = (h * Math.PI) / 180;
  const a = C * Math.cos(hue);
  const b = C * Math.sin(hue);
  const l_ = lightness + 0.3963377774 * a + 0.2158037573 * b;
  const m_ = lightness - 0.1055613458 * a - 0.0638541728 * b;
  const s_ = lightness - 0.0894841775 * a - 1.291485548 * b;
  const l = l_ * l_ * l_;
  const m = m_ * m_ * m_;
  const s = s_ * s_ * s_;
  const r = 4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s;
  const g = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s;
  const bl = -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s;
  return toHex(srgbEncode(r) * 255, srgbEncode(g) * 255, srgbEncode(bl) * 255);
}

function parseRgbChannel(value: string): number | undefined {
  const trimmed = value.trim();
  if (trimmed.endsWith("%")) {
    const pct = Number(trimmed.slice(0, -1));
    if (!Number.isFinite(pct)) return undefined;
    return (pct / 100) * 255;
  }
  const n = Number(trimmed);
  return Number.isFinite(n) ? n : undefined;
}

/** Parse hex, rgb(), or oklch() into `#rrggbb`. */
export function parseCssColor(input: unknown): string | undefined {
  if (typeof input !== "string") return undefined;
  const raw = input.trim();
  if (!raw) return undefined;
  if (HEX.test(raw)) {
    const hex = raw.startsWith("#") ? raw.slice(1) : raw;
    const full = expandShortHex(hex.slice(0, hex.length === 8 ? 6 : hex.length === 4 ? 3 : hex.length));
    if (full.length === 3) return `#${expandShortHex(full).toLowerCase()}`;
    return `#${full.slice(0, 6).toLowerCase()}`;
  }
  const rgb = raw.match(/^rgba?\(\s*([^\s,)/]+)\s*[, ]\s*([^\s,)/]+)\s*[, ]\s*([^\s,)/]+)/i);
  if (rgb) {
    const r = parseRgbChannel(rgb[1]);
    const g = parseRgbChannel(rgb[2]);
    const b = parseRgbChannel(rgb[3]);
    if (r == null || g == null || b == null) return undefined;
    return toHex(r, g, b);
  }
  const oklch = raw.match(/^oklch\(\s*([^\s,/)]+)\s+([^\s,/)]+)\s+([^\s,/)]+)/i);
  if (oklch) {
    const L = Number(oklch[1].replace("%", ""));
    const C = Number(oklch[2]);
    const h = Number(oklch[3].replace("deg", ""));
    const lightness = oklch[1].includes("%") ? L / 100 : L;
    return oklchToHex(lightness, C, h);
  }
  return undefined;
}

export function cssColorOr(input: unknown, fallback: string): string {
  return parseCssColor(input) ?? parseCssColor(fallback) ?? "#ffc37c";
}

export function hexChannels(hex: string): [number, number, number] {
  const parsed = parseCssColor(hex) ?? "#ffc37c";
  return [
    parseInt(parsed.slice(1, 3), 16),
    parseInt(parsed.slice(3, 5), 16),
    parseInt(parsed.slice(5, 7), 16),
  ];
}
