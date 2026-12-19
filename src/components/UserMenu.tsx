import { Link, useHydrated, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { useAuth } from "@/hooks/useAuth";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem,
  DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { LogOut, Sparkles, User as UserIcon, Layers, Pencil, CreditCard } from "lucide-react";
import { usePlan } from "@/hooks/usePlan";
import { PLANS } from "@/lib/plans";
import { EditProfileDialog } from "./EditProfileDialog";

export function UserMenu() {
  const { user, profile, loading, signOut } = useAuth();
  const hydrated = useHydrated();
  const nav = useNavigate();
  const [editOpen, setEditOpen] = useState(false);
  const { plan, usage } = usePlan();

  if (!hydrated || loading) return <div className="h-9 w-9" aria-hidden />;

  if (!user) {
    return (
      <Link
        to="/auth"
        search={{ mode: "signin" }}
        className="text-xs sm:text-sm tracking-wide text-muted-foreground hover:text-foreground transition-colors px-2"
      >
        Sign in
      </Link>
    );
  }

  const label = profile?.username ? `@${profile.username}` : profile?.display_name || user.email;
  const initial = (profile?.username || profile?.display_name || user.email || "A").slice(0, 1).toUpperCase();
  const avatar = profile?.avatar_url ?? null;

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            aria-label="Account menu"
            className="relative grid place-items-center h-9 w-9 rounded-full overflow-hidden bg-aura-gradient text-primary-foreground text-xs font-medium shadow-[0_0_20px_-8px_oklch(0.7_0.2_310/0.7)] ring-1 ring-foreground/10"
          >
            {avatar ? (
              <img src={avatar} alt="" className="h-full w-full object-cover" />
            ) : (
              initial
            )}
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-56">
          <DropdownMenuLabel className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
            <span className="truncate">{label}</span>
            {usage && (
              <span className="rounded-full border border-border/70 px-2 py-0.5 text-[10px] font-normal uppercase tracking-[0.18em] text-muted-foreground">
                {PLANS[plan].name}
              </span>
            )}
          </DropdownMenuLabel>
          <DropdownMenuSeparator />
          <DropdownMenuItem onClick={() => setEditOpen(true)}>
            <Pencil className="h-4 w-4 mr-2" /> Edit profile
          </DropdownMenuItem>
          {profile?.username && (
            <DropdownMenuItem
              onClick={() =>
                nav({ to: "/u/$username", params: { username: profile.username as string } })
              }
            >
              <UserIcon className="h-4 w-4 mr-2" /> My public profile
            </DropdownMenuItem>
          )}
          <DropdownMenuItem onClick={() => nav({ to: "/farm" })}>
            <Sparkles className="h-4 w-4 mr-2" /> My Auras
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => nav({ to: "/settings/artists" })}>
            <Layers className="h-4 w-4 mr-2" /> Artist Profiles
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => nav({ to: "/settings/artists" })}>
            <UserIcon className="h-4 w-4 mr-2" /> Settings
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => nav({ to: "/billing" })}>
            <CreditCard className="h-4 w-4 mr-2" /> Plan &amp; billing
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            onClick={async () => {
              await signOut();
              nav({ to: "/" });
            }}
          >
            <LogOut className="h-4 w-4 mr-2" /> Sign out
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <EditProfileDialog open={editOpen} onOpenChange={setEditOpen} />
    </>
  );
}
