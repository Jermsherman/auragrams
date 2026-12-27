import { useEffect } from "react";
import { useNavigate, useLocation } from "@tanstack/react-router";
import { useAuth } from "@/hooks/useAuth";
import {
  captureAndPersistReturnPath,
  isBlockedReturnPath,
  locationToReturnPath,
} from "@/lib/authReturnPath";

/**
 * Client-side gate for routes that require authentication and a completed
 * profile. Redirects to /auth or /onboarding when needed. Renders children
 * once authenticated and onboarded.
 */
export function RequireAuth({ children, requireOnboarding = true }: { children: React.ReactNode; requireOnboarding?: boolean }) {
  const { user, profile, loading } = useAuth();
  const nav = useNavigate();
  const loc = useLocation();

  useEffect(() => {
    if (loading) return;
    const current = locationToReturnPath(loc);
    // The effect can re-run after the router has already moved to /auth.
    // Never rewrite the return destination to /auth or /onboarding.
    if (isBlockedReturnPath(current) || isBlockedReturnPath(loc.pathname)) return;

    if (!user) {
      const redirect = captureAndPersistReturnPath(loc) ?? "/create";
      nav({ to: "/auth", search: { redirect, mode: "signin" }, replace: true });
      return;
    }
    if (requireOnboarding && profile && !profile.username) {
      const redirect = captureAndPersistReturnPath(loc) ?? "/create";
      nav({ to: "/onboarding", search: { redirect }, replace: true });
    }
  }, [loading, user, profile, requireOnboarding, nav, loc]);

  if (loading || !user) {
    return (
      <div className="min-h-screen grid place-items-center text-muted-foreground text-sm">…</div>
    );
  }
  if (requireOnboarding && profile && !profile.username) {
    return null;
  }
  return <>{children}</>;
}
