/** Artwork card layout. Text is measured first; the planet fits the rest. */

export type ShareVariant = "story" | "square";

export type ShareCardCopy = {
  trackTitle: string;
  artist: string;
  auraName?: string | null;
  traits?: string[];
  story?: string | null;
};

export type ShareCardLayout = {
  width: number;
  height: number;
  brandTop: number;
  brandHeight: number;
  textTop: number;
  textHeight: number;
  planetSize: number;
  planetTop: number;
  titleSize: number;
  subtitleSize: number;
  showAuraSubtitle: boolean;
};

const RING_PAD = 1.28;

function clamp(n: number, min: number, max: number) {
  return Math.max(min, Math.min(max, n));
}

function linesFor(text: string, size: number, maxWidth: number) {
  const chars = Math.max(8, Math.floor(maxWidth / (size * 0.54)));
  return Math.max(1, Math.ceil(text.trim().length / chars));
}

export function shareCardSize(variant: ShareVariant) {
  return variant === "story" ? { width: 1080, height: 1920 } : { width: 1080, height: 1080 };
}

/** Estimate the bottom text block so the planet can use whatever remains. */
export function measureShareText(variant: ShareVariant, copy: ShareCardCopy) {
  const story = variant === "story";
  const title = copy.trackTitle.trim() || "Untitled";
  const artist = copy.artist.trim();
  const aura = (copy.auraName ?? "").trim();
  const showAuraSubtitle = Boolean(aura && aura.toLowerCase() !== title.toLowerCase());
  const traits = (copy.traits ?? []).filter(Boolean).slice(0, 3);
  const note = (copy.story ?? "").trim();
  const titleSize = story ? (title.length > 22 ? 64 : 84) : title.length > 22 ? 48 : 60;
  const subtitleSize = story ? 28 : 22;
  const titleLines = linesFor(title, titleSize, story ? 920 : 900);
  const artistLines = artist ? linesFor(artist, subtitleSize, story ? 900 : 860) : 0;
  const noteLines = note ? Math.min(story ? 4 : 3, linesFor(note, story ? 26 : 20, story ? 880 : 820)) : 0;
  const traitRows = traits.length === 0 ? 0 : traits.length >= 3 ? 2 : 1;
  const traitRowHeight = story ? 56 : 46;
  const textHeight =
    28 +
    titleLines * titleSize * 1.05 +
    (artistLines ? 16 + artistLines * subtitleSize * 1.25 : 0) +
    (showAuraSubtitle ? 14 + subtitleSize * 1.2 : 0) +
    (traitRows ? (story ? 28 : 20) + traitRows * traitRowHeight + (traitRows - 1) * (story ? 14 : 10) : 0) +
    (noteLines ? (story ? 28 : 18) + noteLines * (story ? 26 : 20) * 1.45 : 0) +
    (story ? 64 : 48);
  return { titleSize, subtitleSize, showAuraSubtitle, textHeight, titleLines, noteLines };
}

export function layoutShareCard(variant: ShareVariant, copy: ShareCardCopy): ShareCardLayout {
  const { width, height } = shareCardSize(variant);
  const story = variant === "story";
  const brandTop = story ? 64 : 40;
  const brandHeight = story ? 72 : 56;
  const measured = measureShareText(variant, copy);
  const footer = story ? 72 : 48;
  const textHeight = measured.textHeight;
  const textTop = height - footer - textHeight;
  const gap = story ? 28 : 18;
  const available = Math.max(220, textTop - (brandTop + brandHeight) - gap * 2);
  const maxPlanet = story ? 980 : 560;
  const planetSize = clamp(Math.floor(available / RING_PAD), 240, maxPlanet);
  const planetTop = textTop - gap - planetSize;
  return {
    width,
    height,
    brandTop,
    brandHeight,
    textTop,
    textHeight,
    planetSize,
    planetTop,
    titleSize: measured.titleSize,
    subtitleSize: measured.subtitleSize,
    showAuraSubtitle: measured.showAuraSubtitle,
  };
}

export function shareCardFits(layout: ShareCardLayout) {
  const planetBottom = layout.planetTop + layout.planetSize;
  return (
    layout.planetTop >= layout.brandTop + layout.brandHeight &&
    planetBottom + 12 <= layout.textTop &&
    layout.textTop + layout.textHeight <= layout.height
  );
}
