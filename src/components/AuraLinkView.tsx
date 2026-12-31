// Public-facing AuraLink renderer. Used by both the builder live preview
// and the public /l/$slug page.

import { useEffect, useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { ExternalLink, Sparkles } from "lucide-react";
import { Aurascope } from "./Aurascope";
import { Logo } from "./Logo";
import { AuraLinkAuraCard } from "./AuraLinkAuraCard";
import {
  resolveTheme,
  platformLabel,
  socialPlatformLabel,
  getFontPair,
  buttonShapeClass,
  buttonStyleStyle,
  spacingClass,
  type AuraLinkPage,
  type AuraLinkSectionKey,
} from "@/lib/auralink";
import {
  artistMonogram,
  catalogAuraEntries,
  featuredCatalogAura,
  hasDistinctProfileImage,
  resolveSectionOrder,
} from "@/lib/auraLinkCatalog";
import type { SavedAura } from "@/lib/farm";

export type AuraLinkSocialContext = {
  username?: string | null;
  followers?: number;
  following?: number;
  isFollowing?: boolean;
  isSelf?: boolean;
  onFollow?: () => void;
};

type Props = {
  page: AuraLinkPage;
  auras: SavedAura[];
  showLogo?: boolean;
  className?: string;
  /** Public pages only: analytics event sink (view/play/click/share). */
  onEvent?: (type: "view" | "link_click" | "aura_play" | "share") => void;
  /** Public pages only: show the "Create your own Aura" growth footer. */
  viralFooter?: boolean;
  /** Paid plans can remove the Auragram badge and call to action. */
  hideBadge?: boolean;
  /** Optional social handle / Follow / counts shown with the artist header. */
  social?: AuraLinkSocialContext;
  /** Sample pages keep songs on the page instead of opening /aura/$id. */
  songLinks?: boolean;
  localAudio?: boolean;
};

// Inject Google Fonts <link>s for the chosen font pair (once per pair).
const loadedFontKeys = new Set<string>();
function ensureFontPair(loadParam: string, key: string) {
  if (typeof document === "undefined" || !loadParam) return;
  if (loadedFontKeys.has(key)) return;
  loadedFontKeys.add(key);
  const link = document.createElement("link");
  link.rel = "stylesheet";
  link.href = `https://fonts.googleapis.com/css2?family=${loadParam}&display=swap`;
  link.setAttribute("data-auralink-font", key);
  document.head.appendChild(link);
}

export function AuraLinkView({
  page,
  auras,
  showLogo = true,
  className,
  onEvent,
  viralFooter = false,
  hideBadge = false,
  social,
  songLinks = true,
  localAudio = false,
}: Props) {
  const [playingId, setPlayingIdRaw] = useState<string | null>(null);
  const setPlayingId = (id: string | null) => {
    setPlayingIdRaw(id);
    if (id) onEvent?.("aura_play");
  };
  const theme = resolveTheme(page.theme, auras);
  const extras = theme.extras;
  const featured = featuredCatalogAura(page, auras);
  const [activeAuraId, setActiveAuraId] = useState<string | undefined>(featured?.id);

  useEffect(() => {
    setActiveAuraId(featured?.id);
  }, [featured?.id, page.id]);

  // Load fonts
  const headingPair = getFontPair(extras.fontHeading);
  const bodyPair = getFontPair(extras.fontBody ?? extras.fontHeading);
  useEffect(() => {
    if (headingPair.load) ensureFontPair(headingPair.load, headingPair.key);
    if (bodyPair.key !== headingPair.key && bodyPair.load) ensureFontPair(bodyPair.load, bodyPair.key);
  }, [headingPair.key, headingPair.load, bodyPair.key, bodyPair.load]);

  const headingFont = headingPair.heading ? `"${headingPair.heading}", sans-serif` : undefined;
  const bodyFont = bodyPair.body ? `"${bodyPair.body}", sans-serif` : undefined;

  // Background resolution
  const bg = extras.background;
  const backgroundAura = bg?.kind === "aura" && bg.auraId
    ? auras.find((a) => a.id === bg.auraId) ?? null
    : null;

  const containerStyle: React.CSSProperties = useMemo(() => {
    if (!bg || bg.kind === "preset") {
      return { background: theme.bg, color: theme.accent };
    }
    if (bg.kind === "solid") {
      return { background: theme.bg.includes("gradient") ? undefined : theme.bg, backgroundColor: undefined, color: theme.accent };
    }
    if (bg.kind === "gradient") {
      const angle = bg.gradientAngle ?? 135;
      return {
        background: `linear-gradient(${angle}deg, ${theme.bg.includes("gradient") ? theme.accent + "22" : theme.bg}, ${theme.buttonBg})`,
        color: theme.accent,
      };
    }
    if (bg.kind === "image" && bg.imageUrl) {
      return {
        backgroundImage: `url(${bg.imageUrl})`,
        backgroundSize: "cover",
        backgroundPosition: "center",
        color: theme.accent,
      };
    }
    // aura kind handled by overlay below
    return { background: theme.bg, color: theme.accent };
  }, [bg, theme.bg, theme.accent, theme.buttonBg]);

  const overlayOpacity = bg?.kind === "image" ? (bg.overlayOpacity ?? 0.45) : 0;

  const auraEntries = catalogAuraEntries(page, auras);
  const activeAura =
    auraEntries.find((aura) => aura.id === activeAuraId) ?? featured ?? auraEntries[0];

  const streamingEntries = [...(page.streamingLinks ?? [])].sort((a, b) => a.order - b.order);
  const customEntries = [...(page.customLinks ?? [])].sort((a, b) => a.order - b.order);
  const socialEntries = [...(page.socialLinks ?? [])].sort((a, b) => a.order - b.order);
  const linkEntries = [
    ...streamingEntries.map((l) => ({ id: l.id, kind: "streaming" as const, label: l.label, url: l.url, platformName: l.platformName })),
    ...customEntries.map((l) => ({ id: l.id, kind: "custom" as const, label: l.label, url: l.url, platformName: undefined })),
  ];

  const showStreamingLinks = page.mode !== "auras";
  const showAuras = page.mode !== "streaming_links";

  const btnShape = buttonShapeClass(extras.buttonShape);
  const btnStyle = (extra?: React.CSSProperties): React.CSSProperties => ({
    ...buttonStyleStyle(extras.buttonStyle, theme.buttonBg, theme.accent),
    boxShadow: theme.glow,
    ...(extra ?? {}),
  });

  const sectionOrder = resolveSectionOrder(page.theme);
  const spacing = spacingClass(extras.spacing);
  const distinctAvatar = hasDistinctProfileImage(page.profileImageUrl);
  const monogram = artistMonogram(page.artistName || page.title);

  // Decoration overlays
  const decorations = extras.decorations ?? {};

  const selectTrack = (id: string) => {
    setActiveAuraId(id);
    setPlayingIdRaw(null);
  };

  // ----- Section renderers -----
  const renderSection = (key: AuraLinkSectionKey) => {
    if (key === "profile") {
      return (
        <div key="profile" className="flex w-full max-w-full flex-col items-center" data-testid="artist-header">
          <div className="relative rounded-full p-1.5">
            {distinctAvatar ? (
              <img
                src={page.profileImageUrl}
                alt={page.artistName || page.title}
                data-testid="artist-avatar"
                className="h-28 w-28 rounded-full object-cover ring-2 ring-foreground/15 shadow-2xl"
                style={{ boxShadow: theme.glow }}
              />
            ) : (
              <div
                data-testid="artist-monogram"
                className="grid h-28 w-28 place-items-center rounded-full text-3xl font-medium ring-2 ring-foreground/15 shadow-2xl"
                style={{
                  background: theme.buttonBg,
                  color: theme.accent,
                  boxShadow: theme.glow,
                  fontFamily: headingFont ?? "var(--font-display)",
                }}
                aria-hidden
              >
                {monogram}
              </div>
            )}
          </div>
          <h1
            className="mt-6 max-w-full px-1 text-3xl sm:text-4xl tracking-tight leading-tight break-words"
            style={{ color: theme.accent, fontFamily: headingFont ?? "var(--font-display)" }}
          >
            {page.title || "Untitled AuraLink"}
          </h1>
          {page.artistName && (
            <div className="mt-1 text-sm opacity-80" style={{ fontFamily: bodyFont }}>
              {page.artistName}
            </div>
          )}
          {social?.username && (
            <Link
              to="/u/$username"
              params={{ username: social.username }}
              className="mt-1 text-xs opacity-70 hover:opacity-100"
              data-testid="artist-handle"
            >
              @{social.username}
            </Link>
          )}
          {(social?.followers != null || social?.following != null) && (
            <div className="mt-2 flex flex-wrap justify-center gap-3 text-[11px] opacity-75">
              {social.followers != null && (
                <span>
                  <strong className="tabular-nums">{social.followers}</strong> followers
                </span>
              )}
              {social.following != null && (
                <span>
                  <strong className="tabular-nums">{social.following}</strong> following
                </span>
              )}
            </div>
          )}
          {social && !social.isSelf && (
            <button
              type="button"
              onClick={social.onFollow}
              data-testid="follow-cta"
              className="mt-3 inline-flex min-h-10 items-center rounded-full px-5 text-xs font-medium"
              style={btnStyle()}
            >
              {social.isFollowing ? "Following" : "Follow"}
            </button>
          )}
          {page.description && (
            <p className="mt-3 max-w-xs text-sm opacity-75" style={{ fontFamily: bodyFont }}>
              {page.description}
            </p>
          )}
        </div>
      );
    }

    if (key === "socials" && showStreamingLinks && socialEntries.length > 0) {
      return (
        <div key="socials" className="flex w-full max-w-full flex-wrap justify-center gap-2" data-testid="section-socials">
          {socialEntries.map((s) => (
            <a
              key={s.id}
              href={s.url || "#"}
              target="_blank"
              rel="noreferrer"
              onClick={() => onEvent?.("link_click")}
              className={`inline-flex items-center gap-1.5 px-3 h-8 text-[11px] border border-foreground/15 hover:border-foreground/35 transition-colors ${btnShape}`}
              style={btnStyle()}
              title={socialPlatformLabel(s.platformName)}
            >
              <span className="opacity-90">{socialPlatformLabel(s.platformName)}</span>
            </a>
          ))}
        </div>
      );
    }

    if ((key === "streaming" || key === "custom") && showStreamingLinks && linkEntries.length > 0) {
      const entries = key === "streaming"
        ? linkEntries.filter((l) => l.kind === "streaming")
        : linkEntries.filter((l) => l.kind === "custom");
      if (!entries.length) return null;
      return (
        <div key={key} className="w-full max-w-full space-y-2.5" data-testid={`section-${key}`}>
          {entries.map((l) => (
            <a
              key={l.id}
              href={l.url || "#"}
              target="_blank"
              rel="noreferrer"
              onClick={() => onEvent?.("link_click")}
              className={`group flex h-14 w-full max-w-full items-center justify-between px-5 text-sm font-medium border border-foreground/15 hover:border-foreground/35 transition-all hover:-translate-y-0.5 ${btnShape}`}
              style={btnStyle()}
            >
              <span className="flex min-w-0 items-center gap-3">
                <span className="shrink-0 text-[10px] uppercase tracking-[0.24em] opacity-70">
                  {l.kind === "streaming" ? platformLabel(l.platformName) : "Link"}
                </span>
                <span className="truncate" style={{ fontFamily: bodyFont }}>{l.label}</span>
              </span>
              <ExternalLink className="h-4 w-4 shrink-0 opacity-70 group-hover:opacity-100" />
            </a>
          ))}
        </div>
      );
    }

    if (key === "auras" && showAuras && auraEntries.length > 0 && activeAura) {
      return (
        <div key="auras" className="w-full max-w-full space-y-3" data-testid="section-auras">
          <div className="px-1 text-left text-[10px] uppercase tracking-[0.28em] opacity-70">
            <Sparkles className="mr-1.5 -mt-0.5 inline h-3 w-3" /> Featured song
          </div>
          <AuraLinkAuraCard
            key={activeAura.id}
            aura={activeAura}
            variant="hero"
            themeAccent={theme.accent}
            themeButtonBg={theme.buttonBg}
            themeGlow={theme.glow}
            playingId={playingId}
            onPlayingChange={setPlayingId}
            songLinks={songLinks}
            localAudio={localAudio}
          />
          {auraEntries.length > 1 && (
            <div className="w-full space-y-2" data-testid="track-queue">
              <div className="px-1 text-left text-[10px] uppercase tracking-[0.28em] opacity-70">
                More songs
              </div>
              {auraEntries.map((aura) => (
                <AuraLinkAuraCard
                  key={aura.id}
                  aura={aura}
                  variant="queue"
                  themeAccent={theme.accent}
                  themeButtonBg={theme.buttonBg}
                  themeGlow={theme.glow}
                  playingId={playingId}
                  onPlayingChange={setPlayingId}
                  selected={aura.id === activeAura.id}
                  onSelect={() => selectTrack(aura.id)}
                  songLinks={songLinks}
                  localAudio={localAudio}
                />
              ))}
            </div>
          )}
        </div>
      );
    }
    return null;
  };

  return (
    <div
      className={
        "relative flex min-h-full w-full max-w-full flex-col items-center overflow-x-hidden text-foreground " +
        (className ?? "")
      }
      style={containerStyle}
      data-testid="auralink-view"
    >
      {/* Background image overlay */}
      {bg?.kind === "image" && bg.imageUrl && overlayOpacity > 0 && (
        <div
          className="absolute inset-0 pointer-events-none"
          style={{ background: `rgba(0,0,0,${overlayOpacity})` }}
        />
      )}

      {/* Background aura atmosphere */}
      {backgroundAura && (
        <div className="absolute inset-0 pointer-events-none overflow-hidden opacity-60">
          <div className="absolute inset-0 scale-[1.6] blur-2xl">
            <Aurascope
              aura={{
                id: backgroundAura.id,
                palette: backgroundAura.palette,
                seed: backgroundAura.seed,
                auraName: backgroundAura.auraName,
                colors: backgroundAura.colors,
                coreShape: backgroundAura.coreShape,
                visualStyle: backgroundAura.visualStyle,
              }}
              size="large"
              mode="minimal"
              showLabel={false}
            />
          </div>
        </div>
      )}

      {/* Decorations */}
      {decorations.grain && (
        <div
          aria-hidden
          className="absolute inset-0 pointer-events-none opacity-[0.07] mix-blend-overlay"
          style={{
            backgroundImage:
              "url(\"data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='100' height='100'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='2' stitchTiles='stitch'/></filter><rect width='100%' height='100%' filter='url(%23n)'/></svg>\")",
            backgroundSize: "200px 200px",
          }}
        />
      )}
      {decorations.stars && (
        <div aria-hidden className="absolute inset-0 pointer-events-none overflow-hidden">
          {Array.from({ length: 18 }).map((_, i) => (
            <span
              key={i}
              className="absolute rounded-full bg-white animate-pulse"
              style={{
                width: 2 + (i % 3),
                height: 2 + (i % 3),
                left: `${(i * 53) % 100}%`,
                top: `${(i * 37) % 100}%`,
                opacity: 0.5,
                animationDelay: `${(i % 7) * 0.3}s`,
                animationDuration: "3s",
              }}
            />
          ))}
        </div>
      )}
      {decorations.bokeh && (
        <div aria-hidden className="absolute inset-0 pointer-events-none overflow-hidden">
          {[0, 1, 2].map((i) => (
            <div
              key={i}
              className="absolute rounded-full blur-3xl"
              style={{
                width: 220 + i * 60,
                height: 220 + i * 60,
                background: i === 0 ? theme.accent + "33" : theme.buttonBg,
                top: `${10 + i * 25}%`,
                left: `${i % 2 === 0 ? 10 : 60}%`,
                opacity: 0.5,
              }}
            />
          ))}
        </div>
      )}

      {showLogo && (
        <div className="relative z-10 w-full max-w-md px-5 pt-6">
          <Link to="/" className="opacity-70 hover:opacity-100 transition-opacity">
            <Logo />
          </Link>
        </div>
      )}

      <div
        className={`relative z-10 flex w-full max-w-md flex-col items-center px-5 pt-6 pb-12 text-center ${spacing}`}
        style={{ fontFamily: bodyFont }}
      >
        {sectionOrder.map((key) => {
          const node = renderSection(key);
          if (!node) return null;
          return (
            <div key={key} className="flex w-full max-w-full flex-col items-center">
              {node}
            </div>
          );
        })}

        {linkEntries.length === 0 && auraEntries.length === 0 && (
          <p className="mt-10 text-xs uppercase tracking-[0.28em] opacity-60">
            Nothing added yet
          </p>
        )}

        {hideBadge ? null : viralFooter ? (
          <div className="mt-12 flex flex-col items-center gap-3">
            <Link
              to="/"
              className="inline-flex items-center gap-2 rounded-full bg-aura-gradient text-primary-foreground h-10 px-5 text-xs font-medium shadow-lg transition-transform hover:-translate-y-0.5"
            >
              <Sparkles className="h-3.5 w-3.5" /> Create your own Aura — free
            </Link>
            <Link
              to="/"
              className="text-[10px] uppercase tracking-[0.3em] opacity-60 hover:opacity-100 transition-opacity"
            >
              Made with Auragram
            </Link>
          </div>
        ) : (
          <Link
            to="/"
            className="mt-12 text-[10px] uppercase tracking-[0.3em] opacity-60 hover:opacity-100 transition-opacity"
          >
            Created with Auragram
          </Link>
        )}
      </div>
    </div>
  );
}
