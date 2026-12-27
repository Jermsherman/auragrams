import { PLANET_LOOKS, REACTION_STEPS, type PlanetAuraSettings } from "@/lib/planetAura";
import { cn } from "@/lib/utils";

type Props = {
  settings: PlanetAuraSettings;
  onChange: (next: PlanetAuraSettings) => void;
  lookId?: string | null;
  onLook?: (lookId: string, settings: PlanetAuraSettings) => void;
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

export function PlanetStyleControls({
  settings,
  onChange,
  lookId,
  onLook,
  showOriginal,
  originalActive,
  onOriginal,
}: Props) {
  return (
    <div className="space-y-5" data-testid="planet-style-controls">
      <div>
        <h3 className="text-[10px] uppercase tracking-[0.28em] text-muted-foreground">Quick looks</h3>
        <p className="mt-1 text-xs text-muted-foreground">
          A look changes surface, ring, glow, and motion. The song, seed, and playhead stay the same.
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
              onClick={() => onLook?.(look.id, look.settings)}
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
        </div>
      </details>
    </div>
  );
}
