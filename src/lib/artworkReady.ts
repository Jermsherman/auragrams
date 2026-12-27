/** Wait until fonts and the Aura visual are ready before exporting artwork. */

export function artworkVisualReady(root: ParentNode | null | undefined): boolean {
  if (!root) return false;
  if (root.querySelector("[data-painted=true]")) return true;
  if (root.querySelector("[data-testid=aura-visual-fallback]")) return true;
  if (root.querySelector("[data-testid=planet-fallback]")) return true;
  // A blank canvas is not enough: the planet must finish painting first.
  if (root.querySelector("[data-renderer=planet-v1] canvas") && !root.querySelector("[data-painted=true]")) {
    return false;
  }
  const orb = root.querySelector("[data-orb-float=true], [data-renderer=orb-v1], .aurascope-housing");
  return !!orb;
}

export async function waitForArtworkReady(
  root: ParentNode | null | undefined,
  opts: { timeoutMs?: number; intervalMs?: number } = {},
): Promise<boolean> {
  const timeoutMs = opts.timeoutMs ?? 4000;
  const intervalMs = opts.intervalMs ?? 80;
  if (typeof document !== "undefined" && document.fonts?.ready) {
    try {
      await document.fonts.ready;
    } catch {
      /* font loading should not block a retryable export */
    }
  }
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (artworkVisualReady(root)) return true;
    await new Promise((resolve) => setTimeout(resolve, intervalMs));
  }
  return artworkVisualReady(root);
}
