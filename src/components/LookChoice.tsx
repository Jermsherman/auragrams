import { cn } from "@/lib/utils";

type Props = {
  value: "orb" | "planet";
  onChange: (next: "orb" | "planet") => void;
};

export function LookChoice({ value, onChange }: Props) {
  return (
    <div className="flex justify-center gap-2" role="radiogroup" aria-label="Aura look" data-testid="look-choice">
      {(["orb", "planet"] as const).map((look) => (
        <button
          key={look}
          type="button"
          role="radio"
          aria-checked={value === look}
          data-testid={`look-${look}`}
          onClick={() => onChange(look)}
          className={cn(
            "min-h-11 rounded-full border px-4 text-sm capitalize",
            value === look ? "border-foreground/40 bg-foreground/10" : "border-border/60",
          )}
        >
          {look === "orb" ? "Orb" : "Planet"}
        </button>
      ))}
    </div>
  );
}
