import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { Sparkles } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { onUpgradePrompt } from "@/lib/upgradePrompt";
import { UPGRADE_COPY, type UpgradeReason } from "@/lib/plans";

/** The friendly prompt shown where someone reaches a plan limit. Mounted once in the root layout. */
export function UpgradeDialog() {
  const [reason, setReason] = useState<UpgradeReason | null>(null);
  useEffect(() => onUpgradePrompt(setReason), []);
  const copy = reason ? UPGRADE_COPY[reason] : null;

  return (
    <Dialog open={!!reason} onOpenChange={(open) => !open && setReason(null)}>
      <DialogContent className="glass-hero max-w-sm rounded-3xl">
        <DialogHeader>
          <div className="mx-auto mb-2 grid h-11 w-11 place-items-center rounded-full bg-aura-gradient text-primary-foreground">
            <Sparkles className="h-5 w-5" />
          </div>
          <DialogTitle className="text-center font-display text-xl">{copy?.title}</DialogTitle>
          <DialogDescription className="text-center">{copy?.body}</DialogDescription>
        </DialogHeader>
        <div className="mt-2 flex flex-col gap-2">
          <Link
            to="/pricing"
            onClick={() => setReason(null)}
            className="inline-flex min-h-11 items-center justify-center rounded-full bg-aura-gradient px-5 text-sm font-medium text-primary-foreground press-depth"
          >
            See plans
          </Link>
          <button
            type="button"
            onClick={() => setReason(null)}
            className="inline-flex min-h-11 items-center justify-center rounded-full px-5 text-sm text-muted-foreground hover:text-foreground"
          >
            Not now
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
