import { useHydrated } from "@tanstack/react-router";
import { getPaddleEnvironment } from "@/lib/paddle";

/** Shown only in the preview, where payments run in test mode. */
export function PaymentTestModeBanner() {
  const hydrated = useHydrated();
  if (!hydrated || getPaddleEnvironment() !== "sandbox") return null;
  return (
    <div className="w-full border-b border-border/60 bg-secondary px-4 py-2 text-center text-xs text-secondary-foreground">
      Payments in the preview are in test mode. No real money is charged.{" "}
      <a
        href="https://docs.lovable.dev/features/payments#test-and-live-environments"
        target="_blank"
        rel="noopener noreferrer"
        className="underline font-medium"
      >
        Read more
      </a>
    </div>
  );
}
