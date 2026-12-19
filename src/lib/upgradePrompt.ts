// One upgrade prompt for the whole app: anything that hits a plan limit calls
// promptUpgrade and the dialog mounted in the root layout opens.
import { planLimitReason, type UpgradeReason } from "./plans";

type Listener = (reason: UpgradeReason) => void;
const listeners = new Set<Listener>();

export function onUpgradePrompt(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function promptUpgrade(reason: UpgradeReason) {
  listeners.forEach((l) => l(reason));
}

/** Opens the upgrade prompt if the error is a plan limit. Returns whether it was. */
export function handlePlanLimit(error: unknown): boolean {
  const reason = planLimitReason(error);
  if (!reason) return false;
  promptUpgrade(reason);
  return true;
}
