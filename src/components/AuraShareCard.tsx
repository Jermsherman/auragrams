// Screenshot-optimized Aura card. Rendered at a fixed reference size so
// html-to-image exports at platform-native resolution. Pure presentation
// from already-loaded state — no data fetching.

import { forwardRef } from "react";
import { Aurascope } from "./Aurascope";
import mark from "@/assets/auragram-mark.png";
import type { AuraPalette, PaletteKey } from "@/lib/aura";
import { PALETTES } from "@/lib/aura";
import type { AuraInsight } from "@/lib/auraInsight";
import { isFanShareableStatus } from "@/lib/auraShare";
import { normalizeCoreShape, type CoreShape } from "@/lib/coreShape";
import { parseCssColor } from "@/lib/cssColor";
import { layoutShareCard } from "@/lib/shareCardLayout";
import { usesPlanetRenderer, vividPlanetPalette, type VisualStyle } from "@/lib/visualStyle";

export type ShareVariant = "story" | "square";

type Props = {
  variant: ShareVariant;
  auraName: string;
  trackTitle: string;
  artist: string;
  palette: PaletteKey;
  colors?: AuraPalette;
  traits: string[]; // 3 short labels
  story?: string | null;
  insight?: AuraInsight | null;
  shareUrl?: string | null;
  auraStatus?: import("@/lib/auraStatus").AuraStatus | null;
  coreShape?: CoreShape | unknown;
  visualStyle?: VisualStyle;
};

function trimStory(s: string, max: number): string {
  const t = s.trim().replace(/\s+/g, " ");
  return t.length > max ? t.slice(0, max - 1).replace(/\s+\S*$/, "") + "…" : t;
}

export const AuraShareCard = forwardRef<HTMLDivElement, Props>(function AuraShareCard(
  { variant, auraName, trackTitle, artist, palette, colors, traits, story, shareUrl, auraStatus, coreShape, visualStyle },
  ref,
) {
  const p = PALETTES[palette];
  const planet = usesPlanetRenderer(visualStyle, coreShape);
  const triad = planet
    ? (visualStyle?.colors ?? vividPlanetPalette(colors ?? { primary: p.swatches[0], secondary: p.swatches[1], accent: p.swatches[2], swatches: p.swatches }, visualStyle?.seed ?? 0))
    : [
        parseCssColor(colors?.primary) ?? parseCssColor(p.swatches[0]) ?? "#ffc37c",
        parseCssColor(colors?.secondary) ?? parseCssColor(p.swatches[1]) ?? "#fb507d",
        parseCssColor(colors?.accent) ?? parseCssColor(p.swatches[2]) ?? "#7436b9",
      ];
  const [c0, c1, c2] = triad;

  const isStory = variant === "story";
  const layout = layoutShareCard(variant, { trackTitle, artist, auraName, traits, story });
  const storyText = story ? trimStory(story, isStory ? 140 : 140) : null;
  const takeTraits = traits.filter(Boolean).slice(0, 3);
  const title = trackTitle.trim() || "Untitled";

  const bg = `radial-gradient(ellipse 90% 55% at 50% 8%, ${c0}, transparent 60%), radial-gradient(ellipse 90% 55% at 50% 95%, ${c2}, transparent 60%), linear-gradient(180deg, oklch(0.09 0.03 290), oklch(0.06 0.02 285))`;

  return (
    <div
      ref={ref}
      className="relative overflow-hidden text-foreground"
      data-testid="aura-share-card"
      data-planet-size={layout.planetSize}
      data-text-top={Math.round(layout.textTop)}
      style={{
        width: `${layout.width}px`,
        height: `${layout.height}px`,
        background: bg,
        fontFamily: "'Space Grotesk', 'Inter', ui-sans-serif, system-ui, sans-serif",
      }}
    >
      <div
        aria-hidden
        className="absolute inset-0 pointer-events-none opacity-30 mix-blend-overlay"
        style={{
          background: "radial-gradient(circle at 30% 20%, oklch(1 0 0 / 0.35), transparent 60%)",
        }}
      />

      <div
        className="absolute left-0 right-0 flex items-center justify-center gap-3"
        style={{ top: layout.brandTop }}
      >
        <img
          src={mark}
          alt=""
          crossOrigin="anonymous"
          style={{ height: isStory ? 44 : 36, width: isStory ? 44 : 36, objectFit: "contain" }}
        />
        <span
          className="uppercase text-foreground/85"
          style={{
            letterSpacing: "0.42em",
            fontSize: isStory ? 22 : 18,
            fontWeight: 600,
          }}
        >
          Auragram
        </span>
      </div>

      <div
        className="absolute left-1/2 -translate-x-1/2"
        data-testid="share-planet"
        style={{
          top: layout.planetTop,
          width: layout.planetSize,
          height: layout.planetSize,
        }}
      >
        <Aurascope
          aura={{
            palette,
            colors,
            auraName,
            artistName: artist,
            seed: visualStyle?.seed,
            coreShape: normalizeCoreShape(coreShape),
            visualStyle,
          }}
          size="large"
          mode="minimal"
          showLabel={false}
          animate={false}
          dimension={`${layout.planetSize}px`}
          className="h-full w-full"
        />
      </div>

      <div
        className="absolute inset-x-0 flex flex-col items-center text-center px-16"
        data-testid="share-copy"
        style={{ top: layout.textTop }}
      >
        <div
          className="text-foreground"
          style={{
            fontFamily: "'Space Grotesk', 'Inter', ui-sans-serif, system-ui, sans-serif",
            fontWeight: 700,
            fontSize: layout.titleSize,
            lineHeight: 1.05,
            letterSpacing: "-0.02em",
            maxWidth: isStory ? 940 : 900,
          }}
        >
          {title}
        </div>

        {artist.trim() && (
          <div
            className="text-foreground/75"
            style={{
              marginTop: isStory ? 16 : 12,
              fontSize: layout.subtitleSize,
              fontWeight: 500,
              maxWidth: isStory ? 900 : 860,
            }}
          >
            {artist}
          </div>
        )}

        {layout.showAuraSubtitle && (
          <div
            className="text-aura-gradient"
            style={{
              marginTop: 10,
              fontSize: layout.subtitleSize,
              fontWeight: 600,
              maxWidth: isStory ? 900 : 860,
            }}
          >
            {auraName}
          </div>
        )}

        {takeTraits.length > 0 && (
          <div
            className="flex items-center justify-center flex-wrap"
            style={{ marginTop: isStory ? 28 : 18, gap: isStory ? 14 : 10, maxWidth: isStory ? 940 : 900 }}
          >
            {takeTraits.map((t) => (
              <span
                key={t}
                className="text-foreground/95"
                style={{
                  borderRadius: 999,
                  border: `1px solid ${c0}66`,
                  background: `${c1}22`,
                  padding: isStory ? "14px 26px" : "10px 20px",
                  fontSize: isStory ? 22 : 18,
                  letterSpacing: "0.22em",
                  textTransform: "uppercase",
                  fontWeight: 600,
                }}
              >
                {t}
              </span>
            ))}
          </div>
        )}

        {storyText && (
          <div
            className="text-foreground/85 italic"
            style={{
              marginTop: isStory ? 28 : 18,
              fontSize: isStory ? 26 : 20,
              lineHeight: 1.4,
              position: "relative",
              maxWidth: isStory ? 900 : 820,
            }}
          >
            &ldquo;{storyText}&rdquo;
          </div>
        )}

        <div
          className="text-foreground/60 uppercase"
          style={{
            marginTop: isStory ? 28 : 18,
            fontSize: isStory ? 20 : 16,
            letterSpacing: "0.34em",
            fontWeight: 500,
          }}
        >
          {shareUrl && isFanShareableStatus(auraStatus)
            ? shareUrl.replace(/^https?:\/\//, "")
            : "auragram · discover your song's aura"}
        </div>
      </div>

      <div
        aria-hidden
        className="absolute rounded-full opacity-60 blur-3xl pointer-events-none"
        style={{
          width: isStory ? 520 : 400,
          height: isStory ? 520 : 400,
          background: c1,
          top: -100,
          right: -140,
        }}
      />
      <div
        aria-hidden
        className="absolute rounded-full opacity-50 blur-3xl pointer-events-none"
        style={{
          width: isStory ? 460 : 360,
          height: isStory ? 460 : 360,
          background: c2,
          bottom: -140,
          left: -120,
        }}
      />
    </div>
  );
});
