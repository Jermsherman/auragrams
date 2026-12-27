import { createFileRoute, useLoaderData, Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { Share2 } from "lucide-react";
import { toast } from "sonner";
import { AuraLinkView, type AuraLinkSocialContext } from "@/components/AuraLinkView";
import type { AuraLinkPage } from "@/lib/auralink";
import { getAuraLinkBySlug, loadPublicAuraLinkAuras } from "@/lib/auralinkService";
import { trackPageEvent } from "@/lib/analytics";
import type { SavedAura } from "@/lib/farm";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import {
  getFollowState,
  getPublicProfilesByIds,
  toggleFollow,
  type PublicProfile,
} from "@/lib/social";


type LoaderData = {
  page: AuraLinkPage | null;
  auras: SavedAura[];
  owner: PublicProfile | null;
  seoTitle: string;
  seoDescription: string;
  ogImage?: string;
  badgeHidden: boolean;
};

export const Route = createFileRoute("/l/$slug")({
  loader: async ({ params }): Promise<LoaderData> => {
    const page = await getAuraLinkBySlug(params.slug);
    if (!page) {
      return {
        page: null,
        auras: [],
        owner: null,
        seoTitle: "AuraLink — Auragram",
        seoDescription: "A music-first link page built on Auragram.",
        badgeHidden: false,
      };
    }
    const auras = page.selectedAuraIds.length ? await loadPublicAuraLinkAuras(page) : [];
    const owners = page.userId
      ? await getPublicProfilesByIds([page.userId]).catch(() => ({}) as Record<string, PublicProfile>)
      : {};
    const owner = page.userId ? owners[page.userId] ?? null : null;
    const { data: hidden } = await supabase.rpc("auralink_badge_hidden", { _page_id: page.id });
    const artist = page.artistName || page.title || "Artist";
    return {
      page,
      auras,
      owner,
      seoTitle: page.seoTitle || `${artist} — Music & Links | Auragram`,
      seoDescription:
        page.seoDescription ||
        `Listen to ${artist}, play their Auras, and find every official link — a music-first link page built on Auragram.`,
      ogImage: page.socialPreviewImage || page.profileImageUrl,
      badgeHidden: hidden === true,
    };
  },
  head: ({ params, loaderData }) => {
    const d = loaderData as LoaderData | undefined;
    const title = d?.seoTitle ?? "AuraLink — Auragram";
    const description = d?.seoDescription ?? "A music-first link page built on Auragram.";
    const url = `https://auragrams.lovable.app/l/${params.slug}`;
    const meta: Array<Record<string, string>> = [
      { title },
      { name: "description", content: description },
      { property: "og:title", content: title },
      { property: "og:description", content: description },
      { property: "og:type", content: "profile" },
      { property: "og:url", content: url },
      { name: "twitter:card", content: d?.ogImage ? "summary_large_image" : "summary" },
      { name: "twitter:title", content: title },
      { name: "twitter:description", content: description },
    ];
    if (d?.ogImage) {
      meta.push({ property: "og:image", content: d.ogImage });
      meta.push({ name: "twitter:image", content: d.ogImage });
    }
    const jsonLd: Record<string, unknown> = {
      "@context": "https://schema.org",
      "@type": "ProfilePage",
      url,
      name: title,
      description,
    };
    if (d?.ogImage) jsonLd.image = d.ogImage;
    return {
      meta,
      links: [{ rel: "canonical", href: url }],
      scripts: [{ type: "application/ld+json", children: JSON.stringify(jsonLd) }],
    };
  },
  component: PublicAuraLink,
  errorComponent: () => (
    <div className="min-h-screen grid place-items-center text-center px-6">
      <div>
        <h1 className="font-display text-3xl">AuraLink unavailable.</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Something went wrong loading this page. Try again in a moment.
        </p>
      </div>
    </div>
  ),
});

function PublicAuraLink() {
  const { page, auras, owner, badgeHidden } = useLoaderData({ from: "/l/$slug" });
  const { profile: viewer } = useAuth();
  const [mounted, setMounted] = useState(false);
  const [follow, setFollow] = useState({ followers: 0, following: 0, isFollowing: false });
  const [busy, setBusy] = useState(false);
  const viewTracked = useRef(false);
  useEffect(() => setMounted(true), []);

  // Log one page view per mount (public visitor analytics).
  useEffect(() => {
    if (page && !viewTracked.current) {
      viewTracked.current = true;
      trackPageEvent(page.id, "view");
    }
  }, [page]);

  useEffect(() => {
    if (!owner?.id) return;
    let cancelled = false;
    getFollowState(owner.id, viewer?.id)
      .then((state) => {
        if (!cancelled) setFollow(state);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [owner?.id, viewer?.id]);

  if (page === null) {
    return (
      <div className="min-h-screen grid place-items-center px-6">
        <div className="text-center">
          <h1 className="font-display text-3xl">AuraLink not found.</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            This AuraLink may have been removed or never existed.
          </p>
          <Link
            to="/auralink/create"
            className="mt-6 inline-flex items-center gap-2 rounded-full bg-aura-gradient text-primary-foreground h-11 px-5 text-sm font-medium"
          >
            Build an AuraLink
          </Link>
        </div>
      </div>
    );
  }

  const share = async () => {
    const url = typeof window !== "undefined" ? window.location.href : "";
    try {
      if (navigator.share) {
        await navigator.share({ title: page.title, url });
      } else {
        await navigator.clipboard.writeText(url);
        toast.success("Artist page link copied.");
      }
      trackPageEvent(page.id, "share");
    } catch {
      /* cancelled */
    }
  };

  const onFollow = async () => {
    if (!owner?.id) return;
    if (!viewer?.id) {
      toast("Sign in to follow artists.");
      return;
    }
    if (busy) return;
    setBusy(true);
    const next = !follow.isFollowing;
    setFollow((s) => ({
      ...s,
      isFollowing: next,
      followers: Math.max(0, s.followers + (next ? 1 : -1)),
    }));
    try {
      await toggleFollow(viewer.id, owner.id, !next);
    } catch {
      setFollow((s) => ({
        ...s,
        isFollowing: !next,
        followers: Math.max(0, s.followers + (next ? -1 : 1)),
      }));
      toast.error("Couldn't update follow — try again.");
    } finally {
      setBusy(false);
    }
  };

  const social: AuraLinkSocialContext | undefined = owner
    ? {
        username: owner.username,
        followers: follow.followers,
        following: follow.following,
        isFollowing: follow.isFollowing,
        isSelf: viewer?.id === owner.id,
        onFollow,
      }
    : undefined;

  return (
    <div className="relative min-h-screen overflow-x-hidden">
      {mounted && (
        <button
          onClick={share}
          aria-label="Share artist page"
          className="fixed top-4 right-4 z-30 inline-flex items-center gap-2 rounded-full glass px-4 h-10 text-xs"
        >
          <Share2 className="h-4 w-4" /> Share artist page
        </button>
      )}
      <AuraLinkView
        page={page}
        auras={auras}
        viralFooter
        hideBadge={badgeHidden}
        social={social}
        onEvent={(t) => trackPageEvent(page.id, t)}
      />
    </div>
  );
}
