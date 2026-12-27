import { normalizeCoreShape, type CoreShape } from "@/lib/coreShape";

type Props = {
  shape: CoreShape | unknown;
  primary: string;
  secondary: string;
  glow: string;
  className?: string;
};

/** Static resting artwork used when WebGL is unavailable and for tiny thumbnails. */
export function CoreArtwork({ shape, primary, secondary, glow, className }: Props) {
  const core = normalizeCoreShape(shape);
  if (core === "sphere") {
    return (
      <div
        className={className}
        data-testid="core-artwork-sphere"
        data-core-shape="sphere"
        style={{
          width: "100%",
          height: "100%",
          borderRadius: "50%",
          background: `radial-gradient(circle at 35% 30%, ${glow}, ${secondary} 42%, ${primary} 78%)`,
          boxShadow: `0 0 24px ${glow}`,
        }}
      />
    );
  }

  if (core === "heart") {
    return (
      <svg
        viewBox="0 0 100 100"
        className={className}
        data-testid="core-artwork-heart"
        data-core-shape="heart"
        aria-hidden
        style={{ width: "100%", height: "100%", filter: `drop-shadow(0 0 12px ${glow})` }}
      >
        <defs>
          <radialGradient id="heart-fill" cx="38%" cy="32%" r="70%">
            <stop offset="0%" stopColor={glow} />
            <stop offset="45%" stopColor={secondary} />
            <stop offset="100%" stopColor={primary} />
          </radialGradient>
        </defs>
        <path
          d="M50 86 C22 68 10 52 10 36 C10 22 20 14 32 14 C40 14 46 18 50 26 C54 18 60 14 68 14 C80 14 90 22 90 36 C90 52 78 68 50 86 Z"
          fill="url(#heart-fill)"
        />
      </svg>
    );
  }

  return (
    <svg
      viewBox="0 0 100 100"
      className={className}
      data-testid="core-artwork-cube"
      data-core-shape="cube"
      aria-hidden
      style={{ width: "100%", height: "100%", filter: `drop-shadow(0 0 12px ${glow})` }}
    >
      <polygon points="50,14 86,34 50,54 14,34" fill={glow} opacity="0.95" />
      <polygon points="14,34 50,54 50,90 14,70" fill={secondary} />
      <polygon points="86,34 50,54 50,90 86,70" fill={primary} />
    </svg>
  );
}
