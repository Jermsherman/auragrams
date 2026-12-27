import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Compass, Plus, Search } from "lucide-react";
import { Nav } from "@/components/Nav";
import { Footer } from "@/components/Footer";
import { FeedAuraCard } from "@/components/FeedAuraCard";
import { AuraLinkView } from "@/components/AuraLinkView";
import { useAuth } from "@/hooks/useAuth";
import {
  getFollowState,
  getPublicProfileByUsername,
  listFeedAuras,
  profileLabel,
  toggleFollow,
  type FeedAura,
  type PublicProfile,
} from "@/lib/social";
import {
  getPrimaryPublicAuraLinkForUser,
  loadPublicAuraLinkAuras,
} from "@/lib/auralinkService";
import type { AuraLinkPage } from "@/lib/auralink";
import type { SavedAura } from "@/lib/farm";

type LoaderData = {
  profile: PublicProfile | null;
  auraLink: AuraLinkPage | null;
  auraLinkAuras: SavedAura[];
};

export const Route = createFileRoute("/u/$username")({
  loader: async ({ params }): Promise<LoaderData> => {
    const profile = await getPublicProfileByUsername(params.username).catch(() => null);
    if (!profile) {
      return { profile: null, auraLink: null, auraLinkAuras: [] };
    }
    const auraLink = await getPrimaryPublicAuraLinkForUser(profile.id).catch(() => null);
    const auraLinkAuras = auraLink ? await loadPublicAuraLinkAuras(auraLink).catch(() => []) : [];
    return { profile, auraLink, auraLinkAuras };
  },
  head: ({ params, loaderData }) => {
    const name = loaderData?.profile
      ? profileLabel(loaderData.profile)
      : `@${params.username}`;
    const title = `${name} — Auras & Music | Auragram`;
    const description = `Listen to ${name}'s Auras — living visual identities built from their songs on Auragram.`;
    const url = `https://auragrams.lovable.app/u/${params.username}`;
    return {
      meta: [
        { title },
        { name: "description", content: description },
        { property: "og:title", content: title },
        { property: "og:description", content: description },
        { property: "og:type", content: "profile" },
        { property: "og:url", content: url },
        { name: "twitter:card", content: "summary_large_image" },
      ],
      links: [{ rel: "canonical", href: url }],
    };
  },
  errorComponent: () => (
    <div className="min-h-dvh grid place-items-center text-sm text-muted-foreground">
      We couldn't load this profile.
    </div>
  ),
  notFoundComponent: MissingArtistProfile,
  component: ProfilePage,
});

export function MissingArtistProfile() {
  return (
    <div className="min-h-dvh flex flex-col overflow-x-hidden">
      <Nav />
      <main className="flex flex-1 items-center justify-center px-5 py-16">
        <div
          className="w-full max-w-md rounded-3xl border border-border/60 bg-background/40 p-6 text-center"
          data-testid="missing-profile"
        >
          <h1 className="font-display text-2xl tracking-tight">No artist with that username.</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            This profile may have been renamed, or it has not been created yet.
          </p>
          <div className="mt-6 flex flex-col gap-2 sm:flex-row sm:justify-center">
            <Link
              to="/discover"
              className="inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-aura-gradient px-5 text-sm font-medium text-primary-foreground"
              data-testid="missing-profile-discover"
            >
              <Compass className="h-4 w-4" /> Discover
            </Link>
            <Link
              to="/discover"
              className="inline-flex min-h-11 items-center justify-center gap-2 rounded-full border border-border/70 px-5 text-sm"
              data-testid="missing-profile-search"
            >
              <Search className="h-4 w-4" /> Search
            </Link>
            <Link
              to="/create"
              className="inline-flex min-h-11 items-center justify-center gap-2 rounded-full border border-border/70 px-5 text-sm"
              data-testid="missing-profile-create"
            >
              <Plus className="h-4 w-4" /> Create
            </Link>
          </div>
        </div>
      </main>
      <Footer />
    </div>
  );
}

function ProfilePage() {
  const { profile, auraLink, auraLinkAuras } = Route.useLoaderData() as LoaderData;
  const { profile: viewer } = useAuth();
  const [auras, setAuras] = useState<FeedAura[]>([]);
  const [state, setState] = useState({ followers: 0, following: 0, isFollowing: false });
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!profile?.id) return;
    let cancelled = false;
    listFeedAuras({ ownerIds: [profile.id], limit: 50 })
      .then((rows) => !cancelled && setAuras(rows))
      .catch(() => {});
    getFollowState(profile.id, viewer?.id)
      .then((s) => !cancelled && setState(s))
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [profile?.id, viewer?.id]);

  if (!profile) {
    return <MissingArtistProfile />;
  }

  const isSelf = viewer?.id === profile.id;

  const onFollow = async () => {
    if (!viewer?.id) {
      toast("Sign in to follow artists.");
      return;
    }
    if (busy) return;
    setBusy(true);
    const next = !state.isFollowing;
    setState((s) => ({
      ...s,
      isFollowing: next,
      followers: Math.max(0, s.followers + (next ? 1 : -1)),
    }));
    try {
      await toggleFollow(viewer.id, profile.id, !next);
    } catch {
      setState((s) => ({
        ...s,
        isFollowing: !next,
        followers: Math.max(0, s.followers + (next ? -1 : 1)),
      }));
      toast.error("Couldn't update follow — try again.");
    } finally {
      setBusy(false);
    }
  };

  const initial = (profile.display_name || profile.username || "A").slice(0, 1).toUpperCase();
  const catalogIds = new Set(auraLinkAuras.map((aura) => aura.id));
  const extraAuras = auras.filter((aura) => !catalogIds.has(aura.id));

  return (
    <div className="min-h-dvh flex flex-col overflow-x-hidden">
      <Nav />
      <main className="mx-auto w-full max-w-2xl flex-1 px-5 py-10 sm:px-8">
        <header className="flex min-w-0 items-center gap-4" data-testid="profile-header">
          {profile.avatar_url ? (
            <img
              src={profile.avatar_url}
              alt={`${profileLabel(profile)} profile picture`}
              className="h-20 w-20 shrink-0 rounded-full object-cover ring-1 ring-foreground/10"
            />
          ) : (
            <div className="grid h-20 w-20 shrink-0 place-items-center rounded-full bg-aura-gradient text-xl text-primary-foreground">
              {initial}
            </div>
          )}
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-2xl tracking-tight">{profileLabel(profile)}</h1>
            {profile.username && (
              <div className="text-xs text-muted-foreground">@{profile.username}</div>
            )}
            <div className="mt-1.5 flex flex-wrap gap-4 text-xs text-muted-foreground">
              <span>
                <strong className="tabular-nums text-foreground">{state.followers}</strong> followers
              </span>
              <span>
                <strong className="tabular-nums text-foreground">{state.following}</strong> following
              </span>
              <span>
                <strong className="tabular-nums text-foreground">{auras.length}</strong> Auras
              </span>
            </div>
          </div>
          {!isSelf && (
            <button
              type="button"
              onClick={onFollow}
              disabled={busy}
              data-testid="profile-follow"
              className={`h-10 shrink-0 rounded-full px-5 text-xs font-medium transition-transform hover:-translate-y-0.5 ${
                state.isFollowing
                  ? "border border-border/70 text-muted-foreground"
                  : "bg-aura-gradient text-primary-foreground"
              }`}
            >
              {state.isFollowing ? "Following" : "Follow"}
            </button>
          )}
        </header>

        {auraLink && (
          <section className="mt-8 overflow-hidden rounded-[28px] ring-1 ring-foreground/10" data-testid="profile-auralink">
            <div className="flex flex-wrap items-center justify-between gap-2 px-4 pt-4 text-xs text-muted-foreground">
              <span>Artist page</span>
              <Link
                to="/l/$slug"
                params={{ slug: auraLink.handleSlug }}
                className="uppercase tracking-[0.22em] hover:text-foreground"
                data-testid="profile-auralink-link"
              >
                /l/{auraLink.handleSlug}
              </Link>
            </div>
            <AuraLinkView
              page={auraLink}
              auras={auraLinkAuras}
              showLogo={false}
              className="min-h-0"
            />
          </section>
        )}

        <div className="mt-8 space-y-3">
          {(auraLink ? extraAuras : auras).map((a) => (
            <FeedAuraCard key={a.id} aura={a} />
          ))}
          {!auraLink && !auras.length && (
            <p className="text-sm text-muted-foreground">No public Auras yet.</p>
          )}
        </div>

        <div className="mt-10">
          <Link
            to="/discover"
            className="text-xs uppercase tracking-[0.28em] text-muted-foreground hover:text-foreground transition-colors"
          >
            Discover more artists →
          </Link>
        </div>
      </main>
      <Footer />
    </div>
  );
}
