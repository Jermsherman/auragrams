import { DEFAULT_PLANET_SETTINGS, PLANET_LOOKS, PLANET_RANGES, REACTION_STEPS, type PlanetAuraSettings } from "@/lib/planetAura";
import { cn } from "@/lib/utils";

type Props = {
  settings: PlanetAuraSettings;
  onChange: (next: PlanetAuraSettings) => void;
  lookId?: string | null;
  onLook?: (lookId: string, settings: PlanetAuraSettings) => void;
  songColors?: [string, string, string];
  showOriginal?: boolean;
  originalActive?: boolean;
  onOriginal?: () => void;
};

const FINISH_GROUPS: {
  key: keyof Pick<PlanetAuraSettings, "surface" | "ring" | "glow" | "motion">;
  label: string;
  options: { id: string; label: string }[];
}[] = [
  {
    key: "surface",
    label: "Surface",
    options: [
      { id: "marbled", label: "Marbled" },
      { id: "glassy", label: "Glassy" },
      { id: "smoky", label: "Smoky" },
    ],
  },
  {
    key: "ring",
    label: "Ring",
    options: [
      { id: "off", label: "Off" },
      { id: "orbit", label: "Orbit" },
      { id: "dust", label: "Dust" },
    ],
  },
  {
    key: "glow",
    label: "Glow",
    options: [
      { id: "haze", label: "Haze" },
      { id: "aurora", label: "Aurora" },
      { id: "ember", label: "Ember" },
    ],
  },
  {
    key: "motion",
    label: "Motion",
    options: [
      { id: "calm", label: "Calm" },
      { id: "steady", label: "Steady" },
      { id: "lively", label: "Lively" },
    ],
  },
];

const REACT_GROUPS: { key: keyof PlanetAuraSettings["react"]; label: string; follows: string }[] = [
  { key: "waveform", label: "Waveform", follows: "Follows the full mix on the ring." },
  { key: "bass", label: "Bass", follows: "Follows the low end, 20–200 Hz." },
  { key: "mids", label: "Midrange", follows: "Follows 200 Hz–4 kHz, including guitar and voice." },
  { key: "highs", label: "Highs", follows: "Follows sound above 4 kHz." },
  { key: "attacks", label: "Attacks", follows: "Follows sudden rises in the mix." },
];

function nearestStep(value: number) {
  return REACTION_STEPS.reduce((best, step) =>
    Math.abs(step.value - value) < Math.abs(best.value - value) ? step : best,
  );
}

function Slider({
  label,
  value,
  min,
  max,
  step,
  display,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  display: string;
  onChange: (value: number) => void;
}) {
  return (
    <label className="block text-xs text-muted-foreground">
      <span className="flex justify-between gap-3">
        <span>{label}</span>
        <span className="tabular-nums text-foreground">{display}</span>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
        className="planet-slider mt-2 w-full"
      />
    </label>
  );
}

function pct(value: number) {
  return `${Math.round(value * 100)}%`;
}

function tiltLabel(value: number) {
  const deg = Math.round((value * 180) / Math.PI);
  if (deg === 0) return "Level";
  return deg < 0 ? `${Math.abs(deg)}° left` : `${deg}° right`;
}

function ColorField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <label className="flex items-center justify-between gap-3 text-xs text-muted-foreground">
      <span>{label}</span>
      <input
        type="color"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="planet-color h-11 w-14 cursor-pointer rounded-xl border border-border/60 bg-background p-1"
      />
    </label>
  );
}

export function PlanetStyleControls({
  settings,
  onChange,
  lookId,
  onLook,
  songColors = ["#ffc37c", "#fb507d", "#7436b9"],
  showOriginal,
  originalActive,
  onOriginal,
}: Props) {
  const colors = settings.colors ?? songColors;
  const resetSection = (patch: Partial<PlanetAuraSettings>) => onChange({ ...settings, ...patch });

  return (
    <div className="space-y-5" data-testid="planet-style-controls">
      <div>
        <h3 className="text-[10px] uppercase tracking-[0.28em] text-muted-foreground">Quick looks</h3>
        <p className="mt-1 text-xs text-muted-foreground">
          A look changes colors, surface, ring, glow, and motion. The song, seed, and playhead stay the same.
        </p>
        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {showOriginal && (
            <button
              type="button"
              data-testid="look-original"
              onClick={onOriginal}
              className={cn(
                "min-h-11 rounded-2xl border px-3 py-2 text-left text-xs",
                originalActive ? "border-foreground/40 bg-foreground/10" : "border-border/60",
              )}
            >
              <span className="block font-medium">Original</span>
              <span className="text-muted-foreground">Current Aura</span>
            </button>
          )}
          {PLANET_LOOKS.map((look) => (
            <button
              key={look.id}
              type="button"
              data-testid={`look-${look.id}`}
              onClick={() => onLook?.(look.id, { ...look.settings, colors: [...look.colors] })}
              className={cn(
                "min-h-11 rounded-2xl border px-3 py-2 text-left text-xs",
                lookId === look.id && !originalActive ? "border-foreground/40 bg-foreground/10" : "border-border/60",
              )}
            >
              <span className="block font-medium">{look.label}</span>
              <span className="text-muted-foreground">
                {look.settings.surface} / {look.settings.ring}
              </span>
            </button>
          ))}
        </div>
      </div>

      <details className="rounded-2xl border border-border/60 px-3 py-2" data-testid="colors-section">
        <summary className="cursor-pointer text-[10px] uppercase tracking-[0.28em] text-muted-foreground">Colors</summary>
        <div className="mt-3 space-y-2">
          {(["Main", "Second", "Accent"] as const).map((label, index) => (
            <ColorField
              key={label}
              label={label}
              value={colors[index]}
              onChange={(value) => {
                const next: [string, string, string] = [...colors];
                next[index] = value;
                onChange({ ...settings, colors: next });
              }}
            />
          ))}
          <button
            type="button"
            className="text-xs underline-offset-4 hover:underline"
            onClick={() => {
              const next = { ...settings };
              delete next.colors;
              onChange(next);
            }}
          >
            Reset to song palette
          </button>
        </div>
      </details>

      <details className="rounded-2xl border border-border/60 px-3 py-2" data-testid="finish-section">
        <summary className="cursor-pointer text-[10px] uppercase tracking-[0.28em] text-muted-foreground">
          Finish · {settings.surface} / {settings.ring} / {settings.glow} / {settings.motion}
        </summary>
        <div className="mt-3 space-y-3">
          {FINISH_GROUPS.map((group) => (
            <fieldset key={group.key}>
              <legend className="text-xs text-muted-foreground">{group.label}</legend>
              <div className="mt-1 flex flex-wrap gap-1.5">
                {group.options.map((option) => {
                  const selected = settings[group.key] === option.id;
                  return (
                    <button
                      key={option.id}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => onChange({ ...settings, [group.key]: option.id })}
                      className={cn(
                        "min-h-11 rounded-full border px-3 text-xs",
                        selected ? "border-foreground/40 bg-foreground/10" : "border-border/60",
                      )}
                    >
                      {option.label}
                    </button>
                  );
                })}
              </div>
            </fieldset>
          ))}
          <Slider
            label="Texture scale"
            value={settings.textureScale}
            min={PLANET_RANGES.textureScale.min}
            max={PLANET_RANGES.textureScale.max}
            step={0.01}
            display={pct(settings.textureScale)}
            onChange={(textureScale) => onChange({ ...settings, textureScale })}
          />
          <Slider
            label="Contrast"
            value={settings.contrast}
            min={PLANET_RANGES.contrast.min}
            max={PLANET_RANGES.contrast.max}
            step={0.01}
            display={pct(settings.contrast)}
            onChange={(contrast) => onChange({ ...settings, contrast })}
          />
          <button
            type="button"
            data-testid="reshuffle-texture"
            className="min-h-11 rounded-full border border-border/60 px-3 text-xs"
            onClick={() => onChange({ ...settings, textureShift: (settings.textureShift + 1) % 1000 })}
          >
            Reshuffle texture
          </button>
          <ColorField
            label="Ring color"
            value={settings.ringColor ?? "#ffe7d2"}
            onChange={(ringColor) => onChange({ ...settings, ringColor })}
          />
          <Slider label="Ring tilt" value={settings.ringTilt} min={PLANET_RANGES.ringTilt.min} max={PLANET_RANGES.ringTilt.max} step={0.01} display={tiltLabel(settings.ringTilt)} onChange={(ringTilt) => onChange({ ...settings, ringTilt })} />
          <Slider label="Ring width" value={settings.ringWidth} min={PLANET_RANGES.ringWidth.min} max={PLANET_RANGES.ringWidth.max} step={0.01} display={pct(settings.ringWidth)} onChange={(ringWidth) => onChange({ ...settings, ringWidth })} />
          <Slider label="Ring distance" value={settings.ringDistance} min={PLANET_RANGES.ringDistance.min} max={PLANET_RANGES.ringDistance.max} step={0.01} display={pct(settings.ringDistance)} onChange={(ringDistance) => onChange({ ...settings, ringDistance })} />
          <ColorField
            label="Glow color"
            value={settings.glowColor ?? colors[0]}
            onChange={(glowColor) => onChange({ ...settings, glowColor })}
          />
          <Slider label="Glow intensity" value={settings.glowIntensity} min={PLANET_RANGES.glowIntensity.min} max={PLANET_RANGES.glowIntensity.max} step={0.01} display={pct(settings.glowIntensity)} onChange={(glowIntensity) => onChange({ ...settings, glowIntensity })} />
          <Slider label="Rotation speed" value={settings.spinSpeed} min={PLANET_RANGES.spinSpeed.min} max={PLANET_RANGES.spinSpeed.max} step={0.01} display={pct(settings.spinSpeed)} onChange={(spinSpeed) => onChange({ ...settings, spinSpeed })} />
          <div className="flex gap-2">
            <button
              type="button"
              aria-pressed={settings.spinDirection === 1}
              className={cn("min-h-11 rounded-full border px-3 text-xs", settings.spinDirection === 1 ? "border-foreground/40 bg-foreground/10" : "border-border/60")}
              onClick={() => onChange({ ...settings, spinDirection: 1 })}
            >
              Clockwise
            </button>
            <button
              type="button"
              aria-pressed={settings.spinDirection === -1}
              className={cn("min-h-11 rounded-full border px-3 text-xs", settings.spinDirection === -1 ? "border-foreground/40 bg-foreground/10" : "border-border/60")}
              onClick={() => onChange({ ...settings, spinDirection: -1 })}
            >
              Counterclockwise
            </button>
          </div>
          <Slider label="Planet size" value={settings.planetScale} min={PLANET_RANGES.planetScale.min} max={PLANET_RANGES.planetScale.max} step={0.01} display={pct(settings.planetScale)} onChange={(planetScale) => onChange({ ...settings, planetScale })} />
          <button
            type="button"
            className="text-xs underline-offset-4 hover:underline"
            onClick={() =>
              resetSection({
                surface: DEFAULT_PLANET_SETTINGS.surface,
                ring: DEFAULT_PLANET_SETTINGS.ring,
                glow: DEFAULT_PLANET_SETTINGS.glow,
                motion: DEFAULT_PLANET_SETTINGS.motion,
                textureScale: 1,
                contrast: 1,
                textureShift: 0,
                ringColor: undefined,
                ringTilt: DEFAULT_PLANET_SETTINGS.ringTilt,
                ringWidth: 1,
                ringDistance: 1,
                glowColor: undefined,
                glowIntensity: 1,
                spinSpeed: 1,
                spinDirection: 1,
                planetScale: 1,
              })
            }
          >
            Reset finish
          </button>
        </div>
      </details>

      <details className="rounded-2xl border border-border/60 px-3 py-2" data-testid="reactivity-section">
        <summary className="cursor-pointer text-[10px] uppercase tracking-[0.28em] text-muted-foreground">
          Reactivity
        </summary>
        <div className="mt-3 space-y-3">
          {REACT_GROUPS.map((group) => {
            const current = nearestStep(settings.react[group.key]);
            return (
              <fieldset key={group.key}>
                <legend className="text-xs text-foreground">{group.label}</legend>
                <p className="text-[11px] text-muted-foreground">{group.follows}</p>
                <div className="mt-1 flex flex-wrap gap-1.5">
                  {REACTION_STEPS.map((step) => (
                    <button
                      key={step.id}
                      type="button"
                      aria-pressed={current.id === step.id}
                      onClick={() =>
                        onChange({
                          ...settings,
                          react: { ...settings.react, [group.key]: step.value },
                        })
                      }
                      className={cn(
                        "min-h-11 rounded-full border px-3 text-xs",
                        current.id === step.id ? "border-foreground/40 bg-foreground/10" : "border-border/60",
                      )}
                    >
                      {step.label}
                    </button>
                  ))}
                </div>
              </fieldset>
            );
          })}
          <button
            type="button"
            className="text-xs underline-offset-4 hover:underline"
            onClick={() => onChange({ ...settings, react: { ...DEFAULT_PLANET_SETTINGS.react } })}
          >
            Reset reactivity
          </button>
        </div>
      </details>

      <button
        type="button"
        data-testid="reset-planet"
        className="text-xs underline-offset-4 hover:underline"
        onClick={() => onChange({ ...DEFAULT_PLANET_SETTINGS, react: { ...DEFAULT_PLANET_SETTINGS.react } })}
      >
        Reset planet
      </button>
    </div>
  );
}
