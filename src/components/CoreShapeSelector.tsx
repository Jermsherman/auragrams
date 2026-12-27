import { useRef } from "react";
import { Check } from "lucide-react";
import { CORE_SHAPE_LABELS, normalizeCoreShape, type CoreShape } from "@/lib/coreShape";
import { cn } from "@/lib/utils";

type Props = {
  value: CoreShape | unknown;
  onChange: (shape: CoreShape) => void;
  className?: string;
  /** Existing Heart or Cube can be kept. New Auras only offer the sphere. */
  keepShape?: CoreShape | unknown;
};

export function CoreShapeSelector({ value, onChange, className, keepShape }: Props) {
  const selected = normalizeCoreShape(value);
  const kept = keepShape ? normalizeCoreShape(keepShape) : "sphere";
  const shapes = kept === "sphere" ? (["sphere"] as const) : ([kept, "sphere"] as const);
  const buttons = useRef<Array<HTMLButtonElement | null>>([]);

  if (shapes.length === 1) return null;

  const move = (from: CoreShape, dir: 1 | -1) => {
    const i = Math.max(0, shapes.indexOf(from as (typeof shapes)[number]));
    const next = shapes[(i + dir + shapes.length) % shapes.length];
    onChange(next);
    const idx = shapes.indexOf(next as (typeof shapes)[number]);
    queueMicrotask(() => buttons.current[idx]?.focus());
  };

  return (
    <div className={cn("space-y-2", className)} data-testid="core-shape-selector">
      <div>
        <h3 className="text-[10px] uppercase tracking-[0.28em] text-muted-foreground">Core</h3>
        <p className="mt-1 text-xs text-muted-foreground">
          Keep this shape, or switch to the sphere. Switching is saved only when you apply.
        </p>
      </div>
      <div
        role="radiogroup"
        aria-label="Core shape"
        className="grid grid-cols-2 gap-2"
      >
        {shapes.map((shape, index) => {
          const isSelected = selected === shape;
          return (
            <button
              key={shape}
              ref={(el) => {
                buttons.current[index] = el;
              }}
              type="button"
              role="radio"
              aria-checked={isSelected}
              tabIndex={isSelected ? 0 : -1}
              data-testid={`core-shape-${shape}`}
              onClick={() => onChange(shape)}
              onKeyDown={(e) => {
                if (e.key === " " || e.key === "Enter") {
                  e.preventDefault();
                  onChange(shape);
                }
                if (e.key === "ArrowRight" || e.key === "ArrowDown") {
                  e.preventDefault();
                  move(shape, 1);
                }
                if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
                  e.preventDefault();
                  move(shape, -1);
                }
              }}
              className={cn(
                "relative flex min-h-11 min-w-11 flex-col items-center justify-center gap-1 rounded-2xl border px-2 py-2 text-xs font-medium transition-colors",
                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
                "motion-reduce:transition-none",
                isSelected
                  ? "border-foreground/40 bg-foreground/10 text-foreground"
                  : "border-border/60 bg-background/30 text-muted-foreground hover:bg-foreground/5 hover:text-foreground",
              )}
            >
              {isSelected && (
                <span className="absolute right-1.5 top-1.5 grid h-4 w-4 place-items-center rounded-full bg-aura-gradient text-primary-foreground">
                  <Check className="h-3 w-3" aria-hidden />
                </span>
              )}
              <CoreGlyph shape={shape} />
              <span>{CORE_SHAPE_LABELS[shape]}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function CoreGlyph({ shape }: { shape: CoreShape }) {
  if (shape === "heart") {
    return (
      <svg viewBox="0 0 24 24" className="h-6 w-6" aria-hidden>
        <path
          d="M12 20s-7-4.4-7-9.2C5 8 6.8 6.4 9 6.4c1.3 0 2.4.6 3 1.6.6-1 1.7-1.6 3-1.6 2.2 0 4 1.6 4 4.4C19 15.6 12 20 12 20z"
          fill="currentColor"
        />
      </svg>
    );
  }
  if (shape === "cube") {
    return (
      <svg viewBox="0 0 24 24" className="h-6 w-6" aria-hidden>
        <path d="M12 3.5 20 8v8l-8 4.5L4 16V8l8-4.5z" fill="none" stroke="currentColor" strokeWidth="1.6" />
        <path d="M12 12.2 20 8M12 12.2 4 8M12 12.2V20.5" fill="none" stroke="currentColor" strokeWidth="1.6" />
      </svg>
    );
  }
  return <span className="h-6 w-6 rounded-full bg-current opacity-80" aria-hidden />;
}
