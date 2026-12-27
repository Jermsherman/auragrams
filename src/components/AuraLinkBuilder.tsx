import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { useNavigate, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState, useCallback } from "react";
import { toast } from "sonner";
import {
  ArrowUp,
  ArrowDown,
  Trash2,
  Plus,
  Eye,
  EyeOff,
  Check,
  Sparkles,
  Star,
  ExternalLink,
  Copy,
  FilePlus,
  Pencil,
  BarChart3,
  MousePointerClick,
  Play,
  Share2,
} from "lucide-react";
import { Nav } from "@/components/Nav";
import { Footer } from "@/components/Footer";
import { AuraLinkView } from "@/components/AuraLinkView";
import { Aurascope } from "@/components/Aurascope";
import { useAuth } from "@/hooks/useAuth";
import { getPersonality } from "@/lib/aura";
import {
  PLATFORMS,
  SOCIAL_PLATFORMS,
  THEME_LIST,
  DEFAULT_CUSTOM_THEME,
  DEFAULT_SECTION_ORDER,
  LINKS_FIRST_SECTION_ORDER,
  FONT_PAIRS,
  resolveTheme,
  slugify,
  type AuraLinkBackground,
  type AuraLinkButtonShape,
  type AuraLinkButtonStyle,
  type AuraLinkCustomLink,
  type AuraLinkDecorations,
  type AuraLinkMode,
  type AuraLinkPage,
  type AuraLinkSectionKey,
  type AuraLinkSocialLink,
  type AuraLinkSpacing,
  type AuraLinkStreamingLink,
  type AuraLinkTheme,
  type AuraLinkThemePreset,
} from "@/lib/auralink";
import {
  listMyAuraLinks,
  getAuraLinkById,
  saveAuraLink,
  updateAuraLink,
  deleteAuraLink,
  ensureUniqueSlug,
} from "@/lib/auralinkService";
import { listMyAuras, mapAuraRowToSaved, hydrateSavedAuraAudioUrls } from "@/lib/cloudAura";
import { type SavedAura } from "@/lib/farm";
import { HelpLink } from "@/components/HelpLink";
import { getPageAnalytics, type PageAnalytics } from "@/lib/analytics";
import { handlePlanLimit, promptUpgrade } from "@/lib/upgradePrompt";
import { usePlan } from "@/hooks/usePlan";
import { PLAN_LIMITS, atLimit, insightsRangeLabel } from "@/lib/plans";
import { AURA_STATUS_META } from "@/lib/auraStatus";
import {
  auraLinkPublishState,
  eligibleAuraLinkIds,
  featuredEligibleAuraId,
  isAuraLinkPublicEligible,
  publicAuraLinkSongSet,
  songsThatBecameUnlisted,
  unlistedConsentKey,
  UNLISTED_AURALINK_WARNING,
} from "@/lib/auraLinkEligibility";
import {
  isMusicFirstSectionOrder,
  sectionOrderForMusicFirst,
} from "@/lib/auraLinkCatalog";

function newAuraLinkId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return (crypto as Crypto).randomUUID();
  }
  // Fallback (RFC4122-ish) — only used if crypto.randomUUID isn't available.
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

function uid() {
  return Math.random().toString(36).slice(2, 10);
}

export function AuraLinkBuilder() {
  const { profile } = useAuth();
  const navigate = useNavigate();

  const [auras, setAuras] = useState<SavedAura[]>([]);
  const [savedLinks, setSavedLinks] = useState<AuraLinkPage[]>([]);

  const refreshSaved = useCallback(async () => {
    if (!profile?.id) return;
    try {
      const rows = await listMyAuraLinks(profile.id);
      setSavedLinks(rows);
    } catch (e) {
      console.error(e);
    }
  }, [profile?.id]);

  useEffect(() => {
    if (!profile?.id) return;
    let cancelled = false;
    (async () => {
      try {
        const [auraRows, linkRows] = await Promise.all([
          listMyAuras(profile.id),
          listMyAuraLinks(profile.id),
        ]);
        if (cancelled) return;
        const mapped = auraRows.map(mapAuraRowToSaved);
        await hydrateSavedAuraAudioUrls(mapped);
        if (cancelled) return;
        setAuras(mapped);
        setSavedLinks(linkRows);
      } catch (e) {
        console.error(e);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [profile?.id]);

  const [editingId, setEditingId] = useState<string | null>(null);

  const { plan, usage: planUsage, refresh: refreshPlan } = usePlan();
  const [hideBadge, setHideBadge] = useState(false);
  const canHideBadge = plan !== "free";

  // Insights for the page being edited, as far back as the plan includes.
  const [analytics, setAnalytics] = useState<PageAnalytics | null>(null);
  useEffect(() => {
    setAnalytics(null);
    if (!editingId) return;
    let cancelled = false;
    getPageAnalytics(editingId, PLAN_LIMITS[plan].insights_days)
      .then((a) => { if (!cancelled) setAnalytics(a); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [editingId, plan]);

  // Form state
  const [mode, setMode] = useState<AuraLinkMode>("mixed");
  const [title, setTitle] = useState("");
  const [artistName, setArtistName] = useState(
    profile?.display_name ?? profile?.username ?? "",
  );
  const [description, setDescription] = useState("");
  const [profileImageUrl, setProfileImageUrl] = useState<string>("");
  const [slug, setSlug] = useState("");
  const [theme, setTheme] = useState<AuraLinkThemePreset>("midnight");
  const [customTheme, setCustomTheme] = useState<AuraLinkTheme>({
    ...DEFAULT_CUSTOM_THEME,
  });
  const [themeExtras, setThemeExtras] = useState<{
    fontHeading?: string;
    fontBody?: string;
    buttonShape?: AuraLinkButtonShape;
    buttonStyle?: AuraLinkButtonStyle;
    spacing?: AuraLinkSpacing;
    decorations?: AuraLinkDecorations;
    background?: AuraLinkBackground;
    sectionOrder?: AuraLinkSectionKey[];
  }>({ sectionOrder: [...DEFAULT_SECTION_ORDER] });
  /** When set, the page palette follows this Aura live (theme mode "auraMatch"). */
  const [auraMatchId, setAuraMatchId] = useState<string | undefined>(undefined);
  const themeValue: AuraLinkTheme = auraMatchId
    ? {
        name: "Aura palette",
        mode: "auraMatch",
        sourceAuraId: auraMatchId,
        ...themeExtras,
      }
    : theme === "custom"
      ? { ...customTheme, mode: "custom", name: customTheme.name || "Custom", ...themeExtras }
      : { name: theme, mode: "preset", preset: theme, ...themeExtras };
  const pickTheme = (k: AuraLinkThemePreset) => {
    setAuraMatchId(undefined);
    setTheme(k);
  };

  const [streamingLinks, setStreamingLinks] = useState<AuraLinkStreamingLink[]>([]);
  const [socialLinks, setSocialLinks] = useState<AuraLinkSocialLink[]>([]);
  const [customLinks, setCustomLinks] = useState<AuraLinkCustomLink[]>([]);
  const [selectedAuraIds, setSelectedAuraIds] = useState<string[]>([]);
  const [featuredAuraId, setFeaturedAuraId] = useState<string | undefined>(undefined);
  const [unlistedConsents, setUnlistedConsents] = useState<string[]>([]);
  const [pendingUnlistedId, setPendingUnlistedId] = useState<string | null>(null);
  const consentDestination = editingId ?? "new";

  /** Four representative colors for an Aura (saved palette, else mood defaults). */
  const auraSwatches = (a: SavedAura): string[] => {
    if (a.colors) {
      return [a.colors.shadow, a.colors.primary, a.colors.accent, a.colors.glow];
    }
    const p = getPersonality(a.palette);
    return p.swatches.slice(0, 4);
  };

  /** Derive the custom theme colors from an Aura's palette. */
  const applyAuraPalette = (a: SavedAura) => {
    const c = a.colors;
    const p = getPersonality(a.palette);
    const sw = p.swatches;
    setCustomTheme((prev) => ({
      ...prev,
      mode: "custom",
      name: a.auraName ? `${a.auraName} palette` : prev.name || "Custom",
      backgroundColor: c?.shadow ?? sw[3] ?? prev.backgroundColor,
      primaryAccent: c?.accent ?? sw[0] ?? prev.primaryAccent,
      secondaryAccent: c?.secondary ?? sw[1] ?? prev.secondaryAccent,
      buttonColor: c?.primary ?? sw[2] ?? prev.buttonColor,
      glowColor: c?.glow ?? sw[0] ?? prev.glowColor,
    }));
    setAuraMatchId(undefined);
    setTheme("custom");
    toast.success("Palette copied into your custom theme");
  };




  // SEO & sharing
  const [seoTitle, setSeoTitle] = useState("");
  const [seoDescription, setSeoDescription] = useState("");
  const [socialPreviewImage, setSocialPreviewImage] = useState<string>("");
  const [uploadingSocial, setUploadingSocial] = useState(false);

  const [showPreview, setShowPreview] = useState(false);

  // Reset form to a blank slate (used by "New AuraLink").
  const resetForm = useCallback(() => {
    setEditingId(null);
    setMode("mixed");
    setTitle("");
    setArtistName(profile?.display_name ?? profile?.username ?? "");
    setDescription("");
    setProfileImageUrl("");
    setSlug("");
    setTheme("midnight");
    setAuraMatchId(undefined);
    setCustomTheme({ ...DEFAULT_CUSTOM_THEME });
    setThemeExtras({});

    setStreamingLinks([]);
    setSocialLinks([]);
    setCustomLinks([]);
    setSelectedAuraIds([]);
    setFeaturedAuraId(undefined);
    setUnlistedConsents([]);
    setPendingUnlistedId(null);
    setSeoTitle("");
    setSeoDescription("");
    setSocialPreviewImage("");
    setHideBadge(false);
  }, [profile]);

  // Load an existing AuraLink into the form for editing.
  const loadForEdit = useCallback(async (id: string) => {
    const p = await getAuraLinkById(id);
    if (!p) {
      toast.error("AuraLink not found.");
      return;
    }
    setEditingId(p.id);
    setHideBadge(p.hideBadge === true);
    setMode(p.mode);
    setTitle(p.title);
    setArtistName(p.artistName);
    setDescription(p.description ?? "");
    setProfileImageUrl(p.profileImageUrl ?? "");
    setSlug(p.handleSlug);
    if (typeof p.theme === "string") {
      setTheme(p.theme);
      setAuraMatchId(undefined);
      setThemeExtras({});
    } else {
      const t = p.theme;
      if (t.mode === "auraMatch") {
        setAuraMatchId(t.sourceAuraId ?? p.featuredAuraId ?? p.selectedAuraIds[0]);
        setTheme("custom");
      } else if (t.mode === "custom") {
        setAuraMatchId(undefined);
        setTheme("custom");
        setCustomTheme({ ...DEFAULT_CUSTOM_THEME, ...t });
      } else {
        setAuraMatchId(undefined);
        setTheme((t.preset ?? "midnight") as AuraLinkThemePreset);
      }

      setThemeExtras({
        fontHeading: t.fontHeading,
        fontBody: t.fontBody,
        buttonShape: t.buttonShape,
        buttonStyle: t.buttonStyle,
        spacing: t.spacing,
        decorations: t.decorations,
        background: t.background,
        sectionOrder: t.sectionOrder,
      });
    }
    setStreamingLinks(p.streamingLinks ?? []);
    setSocialLinks(p.socialLinks ?? []);
    setCustomLinks(p.customLinks ?? []);
    setSelectedAuraIds(p.selectedAuraIds ?? []);
    setFeaturedAuraId(p.featuredAuraId);
    setUnlistedConsents([]);
    setPendingUnlistedId(null);
    setSeoTitle(p.seoTitle ?? "");
    setSeoDescription(p.seoDescription ?? "");
    setSocialPreviewImage(p.socialPreviewImage ?? "");
    if (typeof window !== "undefined") {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  }, []);

  // Hydrate from ?id=<auraLinkId> on mount.
  useEffect(() => {
    if (typeof window === "undefined") return;
    const id = new URLSearchParams(window.location.search).get("id");
    if (id) loadForEdit(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // derived
  const computedSlug = useMemo(
    () => slug.trim() ? slugify(slug) : slugify(title || artistName || "auralink"),
    [slug, title, artistName],
  );

  const eligibleSelectedIds = useMemo(
    () => eligibleAuraLinkIds(selectedAuraIds, auras),
    [selectedAuraIds, auras],
  );
  const previewAuras = useMemo(
    () => auras.filter((a) => eligibleSelectedIds.includes(a.id)),
    [auras, eligibleSelectedIds],
  );
  const previewFeaturedId = featuredEligibleAuraId(featuredAuraId, eligibleSelectedIds);

  const previewPage: AuraLinkPage = useMemo(
    () => ({
      id: "preview",
      createdAt: Date.now(),
      updatedAt: Date.now(),
      title: title || "Untitled AuraLink",
      artistName,
      handleSlug: computedSlug,
      description,
      profileImageUrl: profileImageUrl || undefined,
      mode,
      selectedAuraIds: eligibleSelectedIds,
      featuredAuraId: previewFeaturedId,
      streamingLinks,
      socialLinks,
      customLinks,
      theme: themeValue,
      visibility: "public",
      seoTitle: seoTitle.trim() || undefined,
      seoDescription: seoDescription.trim() || undefined,
      socialPreviewImage: socialPreviewImage || undefined,
    }),
    [
      title,
      artistName,
      computedSlug,
      description,
      profileImageUrl,
      mode,
      eligibleSelectedIds,
      previewFeaturedId,
      streamingLinks,
      socialLinks,
      customLinks,
      theme,
      customTheme,
      themeExtras,
      seoTitle,
      seoDescription,
      socialPreviewImage,
    ],
  );

  // ----- Streaming link helpers -----
  const addStreamingLink = () => {
    setStreamingLinks((prev) => [
      ...prev,
      {
        id: uid(),
        platformName: "spotify",
        label: "Spotify",
        url: "",
        order: prev.length,
      },
    ]);
  };
  const updateStreamingLink = (id: string, patch: Partial<AuraLinkStreamingLink>) => {
    setStreamingLinks((prev) => prev.map((l) => (l.id === id ? { ...l, ...patch } : l)));
  };
  const removeStreamingLink = (id: string) => {
    setStreamingLinks((prev) =>
      prev.filter((l) => l.id !== id).map((l, i) => ({ ...l, order: i })),
    );
  };
  const moveStreamingLink = (id: string, dir: -1 | 1) => {
    setStreamingLinks((prev) => {
      const idx = prev.findIndex((l) => l.id === id);
      if (idx < 0) return prev;
      const next = [...prev];
      const swap = idx + dir;
      if (swap < 0 || swap >= next.length) return prev;
      [next[idx], next[swap]] = [next[swap], next[idx]];
      return next.map((l, i) => ({ ...l, order: i }));
    });
  };

  // ----- Social link helpers -----
  const addSocialLink = () => {
    setSocialLinks((prev) => [
      ...prev,
      {
        id: uid(),
        platformName: "instagram",
        label: "Instagram",
        url: "",
        order: prev.length,
      },
    ]);
  };
  const updateSocialLink = (id: string, patch: Partial<AuraLinkSocialLink>) => {
    setSocialLinks((prev) => prev.map((l) => (l.id === id ? { ...l, ...patch } : l)));
  };
  const removeSocialLink = (id: string) => {
    setSocialLinks((prev) =>
      prev.filter((l) => l.id !== id).map((l, i) => ({ ...l, order: i })),
    );
  };

  // ----- Custom link helpers -----
  const addCustomLink = () => {
    setCustomLinks((prev) => [
      ...prev,
      { id: uid(), label: "", url: "", order: prev.length },
    ]);
  };
  const updateCustomLink = (id: string, patch: Partial<AuraLinkCustomLink>) => {
    setCustomLinks((prev) => prev.map((l) => (l.id === id ? { ...l, ...patch } : l)));
  };
  const removeCustomLink = (id: string) => {
    setCustomLinks((prev) =>
      prev.filter((l) => l.id !== id).map((l, i) => ({ ...l, order: i })),
    );
  };

  const confirmUnlistedSelection = (id: string) => {
    const song = auras.find((a) => a.id === id);
    if (song?.status !== "unlisted") return;
    setPendingUnlistedId(null);
    setSelectedAuraIds((prev) => (prev.includes(id) ? prev : [...prev, id]));
    setUnlistedConsents((prev) => {
      const key = unlistedConsentKey(id, consentDestination);
      return prev.includes(key) ? prev : [...prev, key];
    });
  };

  const toggleAura = (id: string) => {
    const song = auras.find((a) => a.id === id);
    const selecting = !selectedAuraIds.includes(id);
    if (selecting && song?.status === "unlisted") {
      setPendingUnlistedId(id);
      return;
    }
    setPendingUnlistedId(null);
    setSelectedAuraIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
    if (!selecting) {
      setUnlistedConsents((prev) =>
        prev.filter((key) => key !== unlistedConsentKey(id, consentDestination)),
      );
    }
    setFeaturedAuraId((cur) => {
      if (cur === id) return undefined;
      // If we just selected the only Aura, feature it.
      return cur;
    });
  };
  const moveAura = (id: string, dir: -1 | 1) => {
    setSelectedAuraIds((prev) => {
      const idx = prev.indexOf(id);
      if (idx < 0) return prev;
      const next = [...prev];
      const swap = idx + dir;
      if (swap < 0 || swap >= next.length) return prev;
      [next[idx], next[swap]] = [next[swap], next[idx]];
      return next;
    });
  };

  const [uploadingCover, setUploadingCover] = useState(false);
  const onImage = async (file: File | null) => {
    if (!file) return;
    setUploadingCover(true);
    try {
      const { uploadAuraLinkCover } = await import("@/lib/auralinkImages");
      const url = await uploadAuraLinkCover(file);
      setProfileImageUrl(url);
    } catch (e) {
      console.error(e);
      toast.error(
        e instanceof Error ? e.message : "Could not upload cover image.",
      );
    } finally {
      setUploadingCover(false);
    }
  };

  const onSocialImage = async (file: File | null) => {
    if (!file) return;
    setUploadingSocial(true);
    try {
      const { uploadAuraLinkCover } = await import("@/lib/auralinkImages");
      const url = await uploadAuraLinkCover(file);
      setSocialPreviewImage(url);
    } catch (e) {
      console.error(e);
      toast.error(
        e instanceof Error ? e.message : "Could not upload preview image.",
      );
    } finally {
      setUploadingSocial(false);
    }
  };

  const totalLinks = streamingLinks.length + socialLinks.length + customLinks.length;

  const publishState = auraLinkPublishState({
    mode,
    title,
    selectedIds: selectedAuraIds,
    songs: auras,
    totalLinks,
    uploadingCover,
    destination: consentDestination,
    unlistedConsents,
  });
  const canPublish = publishState.canPublish;

  const [publishing, setPublishing] = useState(false);

  const publish = async () => {
    if (uploadingCover) {
      toast.error("Cover image is still uploading.");
      return;
    }
    if (!canPublish) {
      toast.error(publishState.blockedReason ?? "Add a title and at least one link or eligible Aura.");
      return;
    }
    if (!profile?.id) {
      toast.error("You need to sign in to do that.");
      return;
    }
    const isEdit = !!editingId;
    if (!isEdit) {
      const latest = (await refreshPlan()) ?? planUsage;
      if (latest && atLimit(latest.plan, "auralinks", latest.auralinks)) {
        promptUpgrade("auralinks");
        return;
      }
    }
    setPublishing(true);
    try {
      const latestRows = await listMyAuras(profile.id);
      const latestSongs = latestRows.map(mapAuraRowToSaved);
      const becameUnlisted = songsThatBecameUnlisted(selectedAuraIds, auras, latestSongs);
      if (becameUnlisted.length > 0) {
        setAuras(latestSongs);
        setUnlistedConsents((prev) =>
          prev.filter(
            (key) => !becameUnlisted.some((id) => key === unlistedConsentKey(id, consentDestination)),
          ),
        );
        toast.error(
          "A song became unlisted after preview. Review the refreshed preview and approve the wider exposure before saving.",
        );
        return;
      }
      setAuras(latestSongs);
      const latestState = auraLinkPublishState({
        mode,
        title,
        selectedIds: selectedAuraIds,
        songs: latestSongs,
        totalLinks,
        uploadingCover,
        destination: consentDestination,
        unlistedConsents,
      });
      if (!latestState.canPublish) {
        toast.error(latestState.blockedReason ?? "Could not save AuraLink. Please try again.");
        return;
      }
      const latestPreview = publicAuraLinkSongSet(selectedAuraIds, latestSongs, featuredAuraId);
      const finalSlug = isEdit
        ? computedSlug
        : await ensureUniqueSlug(computedSlug);
      const id = isEdit ? editingId! : newAuraLinkId();
      const existing = isEdit ? await getAuraLinkById(id) : null;
      const page: AuraLinkPage = {
        id,
        createdAt: existing?.createdAt ?? Date.now(),
        updatedAt: Date.now(),
        title: title.trim(),
        artistName: artistName.trim(),
        handleSlug: finalSlug,
        description: description.trim() || undefined,
        profileImageUrl: profileImageUrl || undefined,
        mode,
        selectedAuraIds: latestPreview.ids,
        featuredAuraId: latestPreview.featuredId,
        streamingLinks: streamingLinks.map((l, i) => ({ ...l, order: i })),
        socialLinks: socialLinks.map((l, i) => ({ ...l, order: i })),
        customLinks: customLinks.map((l, i) => ({ ...l, order: i })),
        theme: themeValue,
        visibility: "public",
        seoTitle: seoTitle.trim() || undefined,
        seoDescription: seoDescription.trim() || undefined,
        socialPreviewImage: socialPreviewImage || undefined,
        hideBadge: canHideBadge && hideBadge,
      };
      const saved = isEdit
        ? await updateAuraLink(id, profile.id, page)
        : await saveAuraLink(profile.id, page);
      if (!saved) {
        throw new Error("AuraLink save did not complete.");
      }
      await refreshSaved();
      void refreshPlan();
      toast.success(isEdit ? "AuraLink updated." : "AuraLink published.");
      navigate({ to: "/l/$slug", params: { slug: finalSlug } });
    } catch (e) {
      console.error(e);
      if (!handlePlanLimit(e)) toast.error("Could not save AuraLink. Please try again.");
    } finally {
      setPublishing(false);
    }
  };

  const onDeleteSaved = async (id: string, t: string) => {
    if (!profile?.id) return;
    if (!confirm(`Delete "${t || "Untitled AuraLink"}"?`)) return;
    try {
      await deleteAuraLink(id, profile.id);
      await refreshSaved();
      if (editingId === id) resetForm();
      toast.success("AuraLink deleted");
    } catch (e) {
      console.error(e);
      toast.error("Could not delete AuraLink. Please try again.");
    }
  };


  const onCopySaved = async (s: string) => {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/l/${s}`);
      toast.success("Artist page link copied");
    } catch {
      toast.error("Could not copy");
    }
  };

  return (
    <div className="min-h-screen flex flex-col">
      <Nav showCta={false} />
      <main className="builder-main-pad flex-1 mx-auto w-full max-w-6xl px-4 sm:px-8 pt-8 sm:pt-14">
        <div className="text-center animate-fade-up">
          <div className="inline-flex items-center gap-2 rounded-full glass px-3 h-7 text-[10px] uppercase tracking-[0.28em] text-muted-foreground">
            <Sparkles className="h-3 w-3" /> AuraLink
          </div>
          <h1 className="mt-3 font-display text-3xl sm:text-5xl tracking-tight">
            {editingId ? "Edit" : "Build"}{" "}
            <span className="text-aura-gradient">AuraLink.</span>
          </h1>
          <p className="mt-2 text-sm sm:text-base text-muted-foreground px-4">
            {editingId
              ? "Update your link page — changes save when you publish."
              : "Create an artist page with streaming links, social links, and songs from My Auras."}
          </p>
          <div className="mt-4 flex justify-center gap-2">
            <HelpLink hash="auralinks" label="What is an AuraLink?" />
            {editingId && (
              <button
                onClick={resetForm}
                className="inline-flex items-center gap-1.5 rounded-full glass px-3 h-7 text-[10px] uppercase tracking-[0.28em] text-muted-foreground hover:text-foreground transition-colors"
              >
                <FilePlus className="h-3 w-3" /> New AuraLink
              </button>
            )}
          </div>
        </div>

        {/* Insights — last 30 days for the page being edited */}
        {editingId && analytics && (
          <section className="mt-8 mx-auto max-w-xl animate-fade-up">
            <div className="glass-card rounded-2xl p-4">
              <div className="flex items-center gap-2 text-[10px] uppercase tracking-[0.28em] text-muted-foreground">
                <BarChart3 className="h-3.5 w-3.5" /> Insights · {insightsRangeLabel(plan)}
              </div>
              <div className="mt-3 grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
                {[
                  { icon: Eye, label: "Views", value: analytics.views },
                  { icon: MousePointerClick, label: "Link clicks", value: analytics.linkClicks },
                  { icon: Play, label: "Aura plays", value: analytics.auraPlays },
                  { icon: Share2, label: "Shares", value: analytics.shares },
                ].map((s) => (
                  <div key={s.label} className="rounded-xl border border-border/50 py-3">
                    <s.icon className="mx-auto h-4 w-4 text-muted-foreground" />
                    <div className="mt-1 font-display text-xl">{s.value}</div>
                    <div className="text-[10px] uppercase tracking-[0.2em] text-muted-foreground">
                      {s.label}
                    </div>
                  </div>
                ))}
              </div>
              <p className="mt-3 text-[11px] text-muted-foreground text-center">
                Share your AuraLink on socials to grow these numbers.
              </p>
              {plan !== "studio" && (
                <button
                  type="button"
                  onClick={() => promptUpgrade("insights")}
                  className="mx-auto mt-1 flex min-h-11 items-center text-[11px] text-foreground/80 underline underline-offset-4"
                >
                  See more history
                </button>
              )}
            </div>
          </section>
        )}

        {/* Library strip — your saved AuraLinks */}
        {savedLinks.length > 0 && (
          <section className="mt-8">
            <div className="flex items-end justify-between mb-3">
              <div>
                <div className="text-[10px] uppercase tracking-[0.28em] text-muted-foreground">
                  Your AuraLinks
                </div>
                <div className="font-display text-base">
                  {savedLinks.length} saved
                </div>
              </div>
              {editingId && (
                <button
                  onClick={resetForm}
                  className="btn-ghost"
                >
                  <FilePlus className="h-3.5 w-3.5" /> New
                </button>
              )}
            </div>
            <div className="flex gap-2 overflow-x-auto pb-1 -mx-1 px-1 snap-x">
              {savedLinks.map((p) => {
                const t = resolveTheme(p.theme, auras);
                const isActive = editingId === p.id;
                const featured =
                  auras.find(
                    (a) => a.id === (p.featuredAuraId ?? p.selectedAuraIds[0]),
                  );
                return (
                  <div
                    key={p.id}
                    className={
                      "group relative shrink-0 snap-start rounded-2xl border p-3 w-[220px] transition-all " +
                      (isActive
                        ? "border-foreground/40 ring-2 ring-foreground/30"
                        : "border-border/60 hover:border-foreground/20")
                    }
                    style={{ background: t.bg }}
                  >
                    <div className="flex items-center gap-2.5">
                      <div
                        className="h-10 w-10 rounded-xl overflow-hidden grid place-items-center shrink-0"
                        style={{ boxShadow: t.glow }}
                      >
                        {p.profileImageUrl ? (
                          <img
                            src={p.profileImageUrl}
                            alt=""
                            className="h-full w-full object-cover"
                          />
                        ) : featured ? (
                          <Aurascope
                            aura={{
                              id: featured.id,
                              palette: featured.palette,
                              seed: featured.seed,
                              auraName: featured.auraName,
                              colors: featured.colors,
                              coreShape: featured.coreShape,
                              visualStyle: featured.visualStyle,
                            }}
                            size="mini"
                            mode="minimal"
                            showLabel={false}
                          />
                        ) : (
                          <Sparkles
                            className="h-4 w-4"
                            style={{ color: t.accent }}
                          />
                        )}
                      </div>
                      <div className="min-w-0 flex-1 text-left">
                        <div
                          className="text-sm font-medium truncate"
                          style={{ color: t.accent }}
                        >
                          {p.title || "Untitled"}
                        </div>
                        <div
                          className="text-[10px] uppercase tracking-[0.2em] truncate opacity-70"
                          style={{ color: t.accent }}
                        >
                          /l/{p.handleSlug}
                        </div>
                      </div>
                    </div>
                    <div className="mt-3 flex items-center gap-1">
                      <button
                        onClick={() => loadForEdit(p.id)}
                        className="flex-1 inline-flex items-center justify-center gap-1 rounded-full h-7 text-[10px] uppercase tracking-[0.22em] border border-foreground/20 hover:bg-foreground/10 transition-colors"
                        style={{ color: t.accent }}
                      >
                        <Pencil className="h-3 w-3" /> Edit
                      </button>
                      <button
                        onClick={() => onCopySaved(p.handleSlug)}
                        aria-label="Copy link"
                        className="grid place-items-center h-7 w-7 rounded-full hover:bg-foreground/10"
                        style={{ color: t.accent }}
                      >
                        <Copy className="h-3 w-3" />
                      </button>
                      <a
                        href={`/l/${p.handleSlug}`}
                        target="_blank"
                        rel="noreferrer"
                        aria-label="Open"
                        className="grid place-items-center h-7 w-7 rounded-full hover:bg-foreground/10"
                        style={{ color: t.accent }}
                      >
                        <ExternalLink className="h-3 w-3" />
                      </a>
                      <button
                        onClick={() => onDeleteSaved(p.id, p.title)}
                        aria-label="Delete"
                        className="grid place-items-center h-7 w-7 rounded-full hover:bg-destructive/20 opacity-70 hover:opacity-100"
                        style={{ color: t.accent }}
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* Mobile preview toggle */}
        <div className="lg:hidden mt-8 flex justify-end">
          <button
            onClick={() => setShowPreview((v) => !v)}
            className="inline-flex items-center gap-2 rounded-full glass px-4 h-10 text-xs"
          >
            {showPreview ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            {showPreview ? "Edit" : "Preview as fan"}
          </button>
        </div>

        <div className="mt-6 grid min-w-0 lg:grid-cols-[1fr_360px] gap-8">
          {/* ----- Form column ----- */}
          <div className={showPreview ? "hidden lg:block" : "builder-form-pad min-w-0 max-w-full"}>
            {/* Mode selector */}
            <Section title="What do you want to share?">
              <div className="grid sm:grid-cols-3 gap-3">
                {(
                  [
                    ["streaming_links", "Streaming Links", "Spotify, Apple Music, more"],
                    ["auras", "Auras", "Your saved songs"],
                    ["mixed", "Mixed Page", "Streaming links + Auras"],
                  ] as const
                ).map(([key, label, hint]) => {
                  const active = mode === key;
                  return (
                    <button
                      key={key}
                      onClick={() => setMode(key)}
                      className={
                        "rounded-2xl p-4 text-left border transition-all " +
                        (active
                          ? "border-foreground/30 bg-aura-gradient/10 shadow-[0_0_30px_-12px_oklch(0.7_0.2_310/0.7)]"
                          : "border-border/60 bg-background/30 hover:bg-foreground/5")
                      }
                    >
                      <div className="font-display text-base">{label}</div>
                      <div className="mt-1 text-xs text-muted-foreground">{hint}</div>
                    </button>
                  );
                })}
              </div>
            </Section>

            {/* Identity */}
            <Section title="AuraLink details">
              <div className="grid sm:grid-cols-2 gap-3">
                <Field label="Title">
                  <input
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="My new EP"
                    className="input-base"
                  />
                </Field>
                <Field label="Artist / Profile name">
                  <input
                    value={artistName}
                    onChange={(e) => setArtistName(e.target.value)}
                    placeholder="Your artist name"
                    className="input-base"
                  />
                </Field>
                <Field label="URL slug">
                  <div className="flex items-stretch rounded-xl bg-background/40 border border-border/60 overflow-hidden focus-within:border-foreground/25">
                    <span className="px-3 grid place-items-center text-xs text-muted-foreground border-r border-border/60">
                      /l/
                    </span>
                    <input
                      value={slug}
                      onChange={(e) => setSlug(e.target.value)}
                      placeholder={computedSlug}
                      spellCheck={false}
                      className="flex-1 bg-transparent px-3 h-10 text-sm outline-none"
                    />
                  </div>
                </Field>
                <Field label="Cover / avatar image">
                  <input
                    type="file"
                    accept="image/*"
                    onChange={(e) => onImage(e.target.files?.[0] ?? null)}
                    className="block text-xs text-muted-foreground file:mr-3 file:rounded-full file:border-0 file:bg-foreground/10 file:px-3 file:py-2 file:text-xs"
                  />
                  {uploadingCover && (
                    <div className="mt-1 text-[10px] uppercase tracking-[0.24em] text-muted-foreground">
                      Uploading…
                    </div>
                  )}
                  {!uploadingCover && profileImageUrl && (
                    <div className="mt-1 text-[10px] uppercase tracking-[0.24em] text-muted-foreground">
                      Uploaded ✓
                    </div>
                  )}
                </Field>
                <Field label="Description (optional)" className="sm:col-span-2">
                  <textarea
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="One-liner for your bio link"
                    rows={2}
                    className="input-base min-h-[64px] py-2"
                  />
                </Field>
              </div>
            </Section>

            {/* Streaming links */}
            {(mode === "streaming_links" || mode === "mixed") && (
              <Section
                title="Streaming Links"
                action={
                  <button onClick={addStreamingLink} className="btn-ghost">
                    <Plus className="h-3.5 w-3.5" /> Add platform
                  </button>
                }
              >
                {streamingLinks.length === 0 ? (
                  <p className="text-sm text-muted-foreground">
                    Add Spotify, Apple Music, SoundCloud, YouTube, Bandcamp, Tidal,
                    and more.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {streamingLinks.map((l, i) => (
                      <div
                        key={l.id}
                        className="rounded-2xl border border-border/60 bg-background/30 p-3 space-y-2"
                      >
                        <div className="flex items-center gap-2">
                          <select
                            value={l.platformName}
                            onChange={(e) => {
                              const v = e.target.value;
                              updateStreamingLink(l.id, {
                                platformName: v,
                                label:
                                  PLATFORMS.find((p) => p.key === v)?.label ?? l.label,
                              });
                            }}
                            className="input-base !h-9 !w-auto"
                          >
                            {PLATFORMS.map((p) => (
                              <option key={p.key} value={p.key}>
                                {p.label}
                              </option>
                            ))}
                          </select>
                          <span className="ml-auto flex items-center gap-1">
                            <button
                              onClick={() => moveStreamingLink(l.id, -1)}
                              disabled={i === 0}
                              className="icon-btn"
                              aria-label="Move up"
                            >
                              <ArrowUp className="h-3.5 w-3.5" />
                            </button>
                            <button
                              onClick={() => moveStreamingLink(l.id, 1)}
                              disabled={i === streamingLinks.length - 1}
                              className="icon-btn"
                              aria-label="Move down"
                            >
                              <ArrowDown className="h-3.5 w-3.5" />
                            </button>
                            <button
                              onClick={() => removeStreamingLink(l.id)}
                              className="icon-btn"
                              aria-label="Remove"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </span>
                        </div>
                        <input
                          value={l.label}
                          onChange={(e) => updateStreamingLink(l.id, { label: e.target.value })}
                          placeholder="Display label"
                          className="input-base"
                        />
                        <input
                          value={l.url}
                          onChange={(e) => updateStreamingLink(l.id, { url: e.target.value })}
                          placeholder={
                            PLATFORMS.find((p) => p.key === l.platformName)?.hint ??
                            "https://…"
                          }
                          spellCheck={false}
                          className="input-base"
                        />
                      </div>
                    ))}
                  </div>
                )}
              </Section>
            )}

            {/* Social links */}
            {(mode === "streaming_links" || mode === "mixed") && (
              <Section
                title="Social Links"
                action={
                  <button onClick={addSocialLink} className="btn-ghost">
                    <Plus className="h-3.5 w-3.5" /> Add social
                  </button>
                }
              >
                {socialLinks.length === 0 ? (
                  <p className="text-sm text-muted-foreground">
                    Add Instagram, TikTok, X, YouTube, Threads, and more.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {socialLinks.map((l) => (
                      <div
                        key={l.id}
                        className="rounded-2xl border border-border/60 bg-background/30 p-3 flex items-center gap-2"
                      >
                        <select
                          value={l.platformName}
                          onChange={(e) => {
                            const v = e.target.value;
                            updateSocialLink(l.id, {
                              platformName: v,
                              label:
                                SOCIAL_PLATFORMS.find((p) => p.key === v)?.label ?? l.label,
                            });
                          }}
                          className="input-base !h-9 !w-auto"
                        >
                          {SOCIAL_PLATFORMS.map((p) => (
                            <option key={p.key} value={p.key}>
                              {p.label}
                            </option>
                          ))}
                        </select>
                        <input
                          value={l.url}
                          onChange={(e) => updateSocialLink(l.id, { url: e.target.value })}
                          placeholder={
                            SOCIAL_PLATFORMS.find((p) => p.key === l.platformName)?.hint ??
                            "https://…"
                          }
                          spellCheck={false}
                          className="input-base flex-1"
                        />
                        <button
                          onClick={() => removeSocialLink(l.id)}
                          className="icon-btn"
                          aria-label="Remove"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </Section>
            )}

            {/* Custom links */}
            {(mode === "streaming_links" || mode === "mixed") && (
              <Section
                title="Custom Links"
                action={
                  <button onClick={addCustomLink} className="btn-ghost">
                    <Plus className="h-3.5 w-3.5" /> Add custom
                  </button>
                }
              >
                {customLinks.length === 0 ? (
                  <p className="text-sm text-muted-foreground">
                    Anything else — merch, tickets, presaves, websites.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {customLinks.map((l) => (
                      <div
                        key={l.id}
                        className="rounded-2xl border border-border/60 bg-background/30 p-3 space-y-2"
                      >
                        <div className="flex items-center gap-2">
                          <input
                            value={l.label}
                            onChange={(e) => updateCustomLink(l.id, { label: e.target.value })}
                            placeholder="Label (e.g. Merch)"
                            className="input-base flex-1"
                          />
                          <button
                            onClick={() => removeCustomLink(l.id)}
                            className="icon-btn"
                            aria-label="Remove"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                        <input
                          value={l.url}
                          onChange={(e) => updateCustomLink(l.id, { url: e.target.value })}
                          placeholder="https://…"
                          spellCheck={false}
                          className="input-base"
                        />
                      </div>
                    ))}
                  </div>
                )}
              </Section>
            )}


            {/* Auras block */}
            {(mode === "auras" || mode === "mixed") && (
              <Section title="Songs from My Auras">
                {auras.length === 0 ? (
                  <div className="rounded-2xl border border-border/60 bg-background/30 p-6 text-center">
                    <h3 className="font-display text-lg">
                      You don&apos;t have any Auras yet.
                    </h3>
                    <p className="mt-1 text-xs text-muted-foreground">
                      Create an Aura first, or build an AuraLink with streaming
                      links.
                    </p>
                    <div className="mt-4 flex justify-center gap-2">
                      <Link to="/create" className="btn-primary">
                        Create an Aura
                      </Link>
                      <button
                        onClick={() => setMode("streaming_links")}
                        className="btn-ghost"
                      >
                        Use Streaming Links
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    {pendingUnlistedId && (
                      <div
                        className="mb-3 max-w-full overflow-visible whitespace-normal break-words rounded-2xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs leading-relaxed"
                        data-testid="unlisted-exposure-warning"
                        role="status"
                      >
                        <p>{UNLISTED_AURALINK_WARNING}</p>
                        <div className="mt-2 flex gap-2">
                          <button
                            type="button"
                            onClick={() => setPendingUnlistedId(null)}
                            className="h-9 rounded-full border border-border/60 px-3 text-xs"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            data-testid="confirm-unlisted-select"
                            onClick={() => confirmUnlistedSelection(pendingUnlistedId)}
                            className="h-9 rounded-full bg-aura-gradient px-3 text-xs font-medium text-primary-foreground"
                          >
                            Add unlisted song
                          </button>
                        </div>
                      </div>
                    )}
                    <div className="grid sm:grid-cols-3 gap-3">
                      {auras.map((a) => {
                        const sel = selectedAuraIds.includes(a.id);
                        const p = getPersonality(a.palette);
                        const swatches: string[] = (
                          a.colors?.swatches && a.colors.swatches.length > 0
                            ? a.colors.swatches
                            : p.swatches
                        ).slice(0, 4);
                        return (
                          <button
                            key={a.id}
                            onClick={() => toggleAura(a.id)}
                            className={
                              "relative rounded-2xl p-3 border transition-all overflow-hidden text-left " +
                              (sel
                                ? "border-foreground/40 ring-2 ring-foreground/30"
                                : "border-border/60 hover:border-foreground/20")
                            }
                            style={{
                              backgroundImage: `radial-gradient(circle at 50% 0%, ${p.atmosphere}, transparent 70%)`,
                              backgroundColor: "oklch(0.12 0.02 280 / 0.6)",
                              boxShadow: sel
                                ? `0 0 30px -10px ${p.glow}`
                                : undefined,
                            }}
                          >
                            {sel && (
                              <span className="absolute top-2 right-2 inline-grid place-items-center h-5 w-5 rounded-full bg-aura-gradient text-primary-foreground">
                                <Check className="h-3 w-3" />
                              </span>
                            )}
                            <div className="flex items-center gap-3">
                              <Aurascope
                                aura={{
                                  id: a.id,
                                  palette: a.palette,
                                  seed: a.seed,
                                  auraName: a.auraName,
                                  colors: a.colors,
                                  coreShape: a.coreShape,
                                  visualStyle: a.visualStyle,
                                }}
                                size="mini"
                                mode="minimal"
                                showLabel={false}
                              />
                              <div className="text-left min-w-0">
                                <div className="text-[10px] uppercase tracking-[0.22em] text-muted-foreground truncate">
                                  {a.auraName}
                                </div>
                                <div className="text-sm font-medium truncate">
                                  {a.trackTitle}
                                </div>
                                {a.status && (
                                  <div className="mt-0.5 text-[10px] uppercase tracking-[0.16em] text-muted-foreground">
                                    {AURA_STATUS_META[a.status].label}
                                    {a.status === "draft" ? " · fans cannot play" : ""}
                                  </div>
                                )}
                              </div>
                            </div>
                            <div className="mt-2 flex items-center gap-1">
                              {swatches.map((c: string, ix: number) => (
                                <span
                                  key={ix}
                                  className="h-2 flex-1 rounded-full ring-1 ring-foreground/15"
                                  style={{ background: c }}
                                />
                              ))}
                            </div>
                          </button>
                        );
                      })}
                    </div>

                    {publishState.draftIds.length > 0 && (
                      <p
                        className="mt-3 text-xs leading-relaxed text-muted-foreground"
                        data-testid="draft-preview-note"
                      >
                        Draft songs stay private. Preview and the public AuraLink only show unlisted
                        or public songs that fans can actually play.
                      </p>
                    )}
                    {publishState.missingIds.length > 0 && (
                      <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
                        Songs that were removed or are no longer available stay off the public page.
                      </p>
                    )}
                    {publishState.unlistedIds.length > 0 && (
                      <label
                        className="mt-3 flex items-start gap-3 rounded-2xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs leading-relaxed"
                        data-testid="unlisted-exposure-warning"
                      >
                        <input
                          type="checkbox"
                          className="mt-0.5"
                          checked={publishState.unlistedIds.every((id) =>
                            unlistedConsents.includes(unlistedConsentKey(id, consentDestination)),
                          )}
                          onChange={(e) => {
                            const keys = publishState.unlistedIds.map((id) =>
                              unlistedConsentKey(id, consentDestination),
                            );
                            setUnlistedConsents((prev) =>
                              e.target.checked
                                ? Array.from(new Set([...prev, ...keys]))
                                : prev.filter((key) => !keys.includes(key)),
                            );
                          }}
                          data-testid="unlisted-exposure-ack"
                        />
                        <span>
                          {UNLISTED_AURALINK_WARNING} Confirm this wider exposure before publishing.
                        </span>
                      </label>
                    )}

                    {selectedAuraIds.length > 0 && (
                      <div className="mt-4">
                        <div className="flex items-center gap-2 mb-2">
                          <div className="inline-flex items-center gap-1.5 rounded-full bg-aura-gradient/15 border border-foreground/15 px-2.5 h-6 text-[10px] uppercase tracking-[0.24em]">
                            <Star className="h-3 w-3" />
                            Featured Hero track
                          </div>
                          <div className="text-[10px] uppercase tracking-[0.24em] text-muted-foreground">
                            · drag to reorder
                          </div>
                        </div>
                        <div className="space-y-1.5">
                          {selectedAuraIds.map((id, i) => {
                            const a = auras.find((x) => x.id === id);
                            if (!a) return null;
                            const p = getPersonality(a.palette);
                            const isFeatured =
                              (featuredAuraId ?? selectedAuraIds[0]) === id;
                            return (
                              <div
                                key={id}
                                className={
                                  "flex min-w-0 max-w-full flex-wrap items-center gap-2 rounded-xl border px-3 py-2 transition-all " +
                                  (isFeatured
                                    ? "border-foreground/30 ring-1 ring-foreground/20"
                                    : "border-border/60 bg-background/30")
                                }
                                style={
                                  isFeatured
                                    ? {
                                        backgroundImage: `radial-gradient(circle at 0% 50%, ${p.atmosphere}, transparent 70%)`,
                                        boxShadow: `0 0 24px -10px ${p.glow}`,
                                      }
                                    : undefined
                                }
                              >
                                <span className="text-xs text-muted-foreground w-5">
                                  {i + 1}.
                                </span>
                                <Aurascope
                                  aura={{
                                    id: a.id,
                                    palette: a.palette,
                                    seed: a.seed,
                                    auraName: a.auraName,
                                    colors: a.colors,
                                    coreShape: a.coreShape,
                                    visualStyle: a.visualStyle,
                                  }}
                                  size="mini"
                                  mode="minimal"
                                  showLabel={false}
                                />
                                <span className="flex-1 truncate text-sm min-w-0">
                                  <span className="block truncate">
                                    {a.trackTitle}
                                  </span>
                                  <span className="block text-[10px] uppercase tracking-[0.2em] text-muted-foreground truncate">
                                    {a.auraName}
                                    {a.status && !isAuraLinkPublicEligible(a.status)
                                      ? " · hidden from fans"
                                      : a.status === "unlisted"
                                        ? " · unlisted"
                                        : ""}
                                  </span>
                                </span>
                                <button
                                  onClick={() =>
                                    setFeaturedAuraId(isFeatured ? undefined : id)
                                  }
                                  className={
                                    "grid place-items-center h-8 w-8 rounded-full transition-all " +
                                    (isFeatured
                                      ? "bg-aura-gradient text-primary-foreground shadow-[0_0_20px_-4px_oklch(0.7_0.2_310/0.9)]"
                                      : "border border-border/60 text-muted-foreground hover:text-foreground")
                                  }
                                  aria-label={
                                    isFeatured ? "Unfeature" : "Feature this Aura"
                                  }
                                  title={
                                    isFeatured
                                      ? "Featured on AuraLink hero"
                                      : "Feature this Aura on the AuraLink hero"
                                  }
                                >
                                  <Star
                                    className={
                                      "h-3.5 w-3.5 " +
                                      (isFeatured ? "fill-current" : "")
                                    }
                                  />
                                </button>
                                <button
                                  onClick={() => moveAura(id, -1)}
                                  disabled={i === 0}
                                  className="icon-btn"
                                  aria-label="Move up"
                                >
                                  <ArrowUp className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  onClick={() => moveAura(id, 1)}
                                  disabled={i === selectedAuraIds.length - 1}
                                  className="icon-btn"
                                  aria-label="Move down"
                                >
                                  <ArrowDown className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  onClick={() => toggleAura(id)}
                                  className="icon-btn"
                                  aria-label="Remove"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </>
                )}
              </Section>
            )}

            {/* Theme */}
            <Section title="Choose a theme">
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
                {THEME_LIST.map((t) => (
                  <button
                    key={t.key}
                    onClick={() => pickTheme(t.key)}
                    className={
                      "rounded-xl p-3 border text-left transition-all min-h-[64px] " +
                      (!auraMatchId && theme === t.key
                        ? "border-foreground/40 ring-2 ring-foreground/30"
                        : "border-border/60 hover:border-foreground/20")
                    }
                    style={{ background: t.bg }}
                  >
                    <div
                      className="text-[11px] uppercase tracking-[0.22em]"
                      style={{ color: t.accent }}
                    >
                      {t.name}
                    </div>
                  </button>
                ))}
                {/* Custom tile */}
                <button
                  onClick={() => pickTheme("custom")}
                  className={
                    "rounded-xl p-3 border text-left transition-all min-h-[64px] relative overflow-hidden " +
                    (!auraMatchId && theme === "custom"
                      ? "border-foreground/40 ring-2 ring-foreground/30"
                      : "border-border/60 hover:border-foreground/20")
                  }
                  style={{
                    background: `radial-gradient(ellipse at top, ${customTheme.primaryAccent}33 0%, ${customTheme.backgroundColor} 65%, ${customTheme.backgroundColor} 100%)`,
                  }}
                >
                  <div
                    className="text-[11px] uppercase tracking-[0.22em]"
                    style={{ color: customTheme.primaryAccent }}
                  >
                    Custom
                  </div>
                  <div className="mt-1.5 flex gap-1">
                    {[
                      customTheme.backgroundColor,
                      customTheme.primaryAccent,
                      customTheme.secondaryAccent,
                      customTheme.glowColor,
                    ].map((c, i) => (
                      <span
                        key={i}
                        className="h-2.5 w-2.5 rounded-full ring-1 ring-foreground/20"
                        style={{ background: c }}
                      />
                    ))}
                  </div>
                </button>
              </div>

              {/* Match Aura palette — derive the page look from one of your Auras */}
              {selectedAuraIds.length > 0 && (
                <div className="mt-4 rounded-2xl glass-strong p-4 space-y-3">
                  <div className="flex items-center justify-between gap-3">
                    <div className="text-[10px] uppercase tracking-[0.28em] text-muted-foreground">
                      Match Aura palette
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        const f = auras.find(
                          (a) => a.id === (featuredAuraId ?? selectedAuraIds[0]),
                        );
                        if (f) applyAuraPalette(f);
                      }}
                      className="text-[10px] uppercase tracking-[0.22em] text-foreground/70 hover:text-foreground transition-colors"
                    >
                      Use featured Aura
                    </button>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Copy an Aura&apos;s colors into your custom theme, or lock the page to follow one
                    Aura live.
                  </p>

                  <label className="flex items-start gap-3 rounded-xl border border-border/60 bg-background/30 p-3 cursor-pointer">
                    <input
                      type="checkbox"
                      className="mt-0.5"
                      checked={!!auraMatchId}
                      onChange={(e) =>
                        setAuraMatchId(
                          e.target.checked
                            ? (featuredAuraId ?? selectedAuraIds[0])
                            : undefined,
                        )
                      }
                    />
                    <span>
                      <span className="block text-xs font-medium">Always match this Aura</span>
                      <span className="block text-[11px] text-muted-foreground">
                        The page re-reads the Aura&apos;s palette every time it loads, so editing the
                        Aura updates your AuraLink too.
                      </span>
                    </span>
                  </label>

                  <div className="flex flex-wrap gap-2">
                    {auras
                      .filter((a) => selectedAuraIds.includes(a.id))
                      .map((a) => {
                        const sw = auraSwatches(a);
                        const live = auraMatchId === a.id;
                        return (
                          <button
                            key={a.id}
                            type="button"
                            onClick={() =>
                              auraMatchId ? setAuraMatchId(a.id) : applyAuraPalette(a)
                            }
                            className={
                              "rounded-xl border bg-background/30 px-3 py-2 text-left transition-colors " +
                              (live
                                ? "border-foreground/40 ring-2 ring-foreground/25"
                                : "border-border/60 hover:border-foreground/25")
                            }
                          >
                            <div className="flex gap-1">
                              {sw.map((c, i) => (
                                <span
                                  key={i}
                                  className="h-3 w-3 rounded-full ring-1 ring-foreground/15"
                                  style={{ background: c }}
                                />
                              ))}
                            </div>
                            <div className="mt-1.5 text-[11px] truncate max-w-[140px]">
                              {a.auraName ?? a.trackTitle}
                            </div>
                          </button>
                        );
                      })}
                  </div>

                </div>
              )}

              {theme === "custom" && !auraMatchId && (
                <div className="mt-4 rounded-2xl glass-strong p-4 space-y-3">
                  <div className="text-[10px] uppercase tracking-[0.28em] text-muted-foreground">
                    Build your custom theme
                  </div>
                  <div className="grid grid-cols-2 gap-3">

                    {[
                      { key: "backgroundColor", label: "Background" },
                      { key: "primaryAccent", label: "Primary accent" },
                      { key: "secondaryAccent", label: "Secondary accent" },
                      { key: "buttonColor", label: "Button" },
                      { key: "glowColor", label: "Glow" },
                    ].map((f) => (
                      <label key={f.key} className="flex items-center gap-2 text-xs text-muted-foreground">
                        <input
                          type="color"
                          value={(customTheme as unknown as Record<string, string | undefined>)[f.key] ?? "#1a1430"}
                          onChange={(e) =>
                            setCustomTheme((c) => ({ ...c, [f.key]: e.target.value }))
                          }
                          className="h-8 w-8 rounded-md border border-border/50 bg-transparent cursor-pointer"
                        />
                        <span>{f.label}</span>
                      </label>
                    ))}
                  </div>
                  <input
                    type="text"
                    value={customTheme.name}
                    onChange={(e) =>
                      setCustomTheme((c) => ({ ...c, name: e.target.value.slice(0, 32) }))
                    }
                    placeholder="Name this theme (optional)"
                    className="w-full rounded-lg bg-background/40 border border-border/60 px-3 h-9 text-sm outline-none focus:border-foreground/25"
                  />
                </div>
              )}
            </Section>

            {/* Layout & polish — deep customization that applies to any theme */}
            <Section title="Layout & polish">
              <div className="space-y-4">
                <div className="grid sm:grid-cols-2 gap-3">
                  <label className="block">
                    <span className="text-[10px] uppercase tracking-[0.24em] text-muted-foreground/80 px-1">Heading font</span>
                    <select
                      value={themeExtras.fontHeading ?? "default"}
                      onChange={(e) => setThemeExtras((x) => ({ ...x, fontHeading: e.target.value === "default" ? undefined : e.target.value }))}
                      className="mt-1.5 input-base !h-10"
                    >
                      {FONT_PAIRS.map((p) => (
                        <option key={p.key} value={p.key}>{p.label}{p.heading ? ` — ${p.heading}` : ""}</option>
                      ))}
                    </select>
                  </label>
                  <label className="block">
                    <span className="text-[10px] uppercase tracking-[0.24em] text-muted-foreground/80 px-1">Body font</span>
                    <select
                      value={themeExtras.fontBody ?? themeExtras.fontHeading ?? "default"}
                      onChange={(e) => setThemeExtras((x) => ({ ...x, fontBody: e.target.value === "default" ? undefined : e.target.value }))}
                      className="mt-1.5 input-base !h-10"
                    >
                      {FONT_PAIRS.map((p) => (
                        <option key={p.key} value={p.key}>{p.label}{p.body ? ` — ${p.body}` : ""}</option>
                      ))}
                    </select>
                  </label>
                </div>

                <div className="grid sm:grid-cols-3 gap-3">
                  <label className="block">
                    <span className="text-[10px] uppercase tracking-[0.24em] text-muted-foreground/80 px-1">Button shape</span>
                    <select
                      value={themeExtras.buttonShape ?? "pill"}
                      onChange={(e) => setThemeExtras((x) => ({ ...x, buttonShape: e.target.value as AuraLinkButtonShape }))}
                      className="mt-1.5 input-base !h-10"
                    >
                      {(["pill","rounded","soft","square","glass"] as AuraLinkButtonShape[]).map((s) => (
                        <option key={s} value={s}>{s}</option>
                      ))}
                    </select>
                  </label>
                  <label className="block">
                    <span className="text-[10px] uppercase tracking-[0.24em] text-muted-foreground/80 px-1">Button style</span>
                    <select
                      value={themeExtras.buttonStyle ?? "solid"}
                      onChange={(e) => setThemeExtras((x) => ({ ...x, buttonStyle: e.target.value as AuraLinkButtonStyle }))}
                      className="mt-1.5 input-base !h-10"
                    >
                      {(["solid","outline","ghost","gradient"] as AuraLinkButtonStyle[]).map((s) => (
                        <option key={s} value={s}>{s}</option>
                      ))}
                    </select>
                  </label>
                  <label className="block">
                    <span className="text-[10px] uppercase tracking-[0.24em] text-muted-foreground/80 px-1">Spacing</span>
                    <select
                      value={themeExtras.spacing ?? "comfy"}
                      onChange={(e) => setThemeExtras((x) => ({ ...x, spacing: e.target.value as AuraLinkSpacing }))}
                      className="mt-1.5 input-base !h-10"
                    >
                      {(["compact","comfy","airy"] as AuraLinkSpacing[]).map((s) => (
                        <option key={s} value={s}>{s}</option>
                      ))}
                    </select>
                  </label>
                </div>

                <div>
                  <div className="text-[10px] uppercase tracking-[0.24em] text-muted-foreground/80 px-1 mb-2">Decorations</div>
                  <div className="flex flex-wrap gap-2">
                    {(["grain","stars","bokeh"] as (keyof AuraLinkDecorations)[]).map((k) => {
                      const on = !!themeExtras.decorations?.[k];
                      return (
                        <button
                          key={k}
                          type="button"
                          onClick={() => setThemeExtras((x) => ({ ...x, decorations: { ...(x.decorations ?? {}), [k]: !on } }))}
                          className={
                            "rounded-full px-3 h-8 text-[11px] uppercase tracking-[0.2em] border transition-colors " +
                            (on ? "border-foreground/40 bg-foreground/10" : "border-border/60 text-muted-foreground hover:text-foreground")
                          }
                        >
                          {k}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <div className="text-[10px] uppercase tracking-[0.24em] text-muted-foreground/80 px-1 mb-2">Background</div>
                  <div className="flex flex-wrap gap-2 mb-3">
                    {(["preset","gradient","image","aura"] as const).map((k) => {
                      const on = (themeExtras.background?.kind ?? "preset") === k;
                      return (
                        <button
                          key={k}
                          type="button"
                          onClick={() =>
                            setThemeExtras((x) => ({
                              ...x,
                              background: k === "preset" ? undefined : { ...(x.background ?? { kind: k }), kind: k },
                            }))
                          }
                          className={
                            "rounded-full px-3 h-8 text-[11px] uppercase tracking-[0.2em] border transition-colors " +
                            (on ? "border-foreground/40 bg-foreground/10" : "border-border/60 text-muted-foreground hover:text-foreground")
                          }
                        >
                          {k}
                        </button>
                      );
                    })}
                  </div>
                  {themeExtras.background?.kind === "image" && (
                    <div className="space-y-2">
                      <input
                        type="file"
                        accept="image/*"
                        onChange={async (e) => {
                          const file = e.target.files?.[0];
                          if (!file) return;
                          try {
                            const { uploadAuraLinkCover } = await import("@/lib/auralinkImages");
                            const url = await uploadAuraLinkCover(file);
                            setThemeExtras((x) => ({ ...x, background: { ...(x.background ?? { kind: "image" }), kind: "image", imageUrl: url } }));
                          } catch (err) {
                            toast.error(err instanceof Error ? err.message : "Could not upload");
                          }
                        }}
                        className="block text-xs text-muted-foreground file:mr-3 file:rounded-full file:border-0 file:bg-foreground/10 file:px-3 file:py-2 file:text-xs"
                      />
                      <label className="block text-[11px] text-muted-foreground">
                        Overlay darkness
                        <input
                          type="range" min={0} max={100}
                          value={Math.round(((themeExtras.background?.overlayOpacity ?? 0.45)) * 100)}
                          onChange={(e) => setThemeExtras((x) => ({ ...x, background: { ...(x.background ?? { kind: "image" }), kind: "image", overlayOpacity: Number(e.target.value) / 100 } }))}
                          className="w-full"
                        />
                      </label>
                    </div>
                  )}
                  {themeExtras.background?.kind === "gradient" && (
                    <label className="block text-[11px] text-muted-foreground">
                      Angle
                      <input
                        type="range" min={0} max={360}
                        value={themeExtras.background?.gradientAngle ?? 135}
                        onChange={(e) => setThemeExtras((x) => ({ ...x, background: { ...(x.background ?? { kind: "gradient" }), kind: "gradient", gradientAngle: Number(e.target.value) } }))}
                        className="w-full"
                      />
                    </label>
                  )}
                  {themeExtras.background?.kind === "aura" && (
                    <select
                      value={themeExtras.background?.auraId ?? ""}
                      onChange={(e) => setThemeExtras((x) => ({ ...x, background: { ...(x.background ?? { kind: "aura" }), kind: "aura", auraId: e.target.value || undefined } }))}
                      className="input-base !h-10"
                    >
                      <option value="">— Pick an Aura —</option>
                      {auras.map((a) => (
                        <option key={a.id} value={a.id}>{a.auraName} · {a.trackTitle}</option>
                      ))}
                    </select>
                  )}
                </div>

                <div>
                  <div className="mb-3 flex items-center justify-between gap-3 rounded-xl border border-border/60 bg-background/30 px-3 py-3">
                    <div className="min-w-0">
                      <Label htmlFor="music-first-order" className="text-sm">Music first</Label>
                      <p className="mt-1 text-xs text-muted-foreground">
                        Show the featured song and catalog above streaming and custom links. Turn off to put links first.
                      </p>
                    </div>
                    <Switch
                      id="music-first-order"
                      data-testid="music-first-toggle"
                      checked={isMusicFirstSectionOrder(themeExtras.sectionOrder)}
                      onCheckedChange={(checked) =>
                        setThemeExtras((x) => ({
                          ...x,
                          sectionOrder: sectionOrderForMusicFirst(checked),
                        }))
                      }
                    />
                  </div>
                  <div className="text-[10px] uppercase tracking-[0.24em] text-muted-foreground/80 px-1 mb-2">Section order</div>
                  <div className="space-y-1.5">
                    {(themeExtras.sectionOrder?.length
                      ? themeExtras.sectionOrder
                      : editingId
                        ? LINKS_FIRST_SECTION_ORDER
                        : DEFAULT_SECTION_ORDER
                    ).map((k, i, arr) => (
                      <div key={k} className="flex items-center gap-2 rounded-xl border border-border/60 bg-background/30 px-3 py-2">
                        <span className="text-xs text-muted-foreground w-6">{i + 1}.</span>
                        <span className="flex-1 text-sm capitalize">{k}</span>
                        <button
                          className="icon-btn"
                          aria-label="Move up"
                          disabled={i === 0}
                          onClick={() => {
                            const next = [...arr];
                            [next[i - 1], next[i]] = [next[i], next[i - 1]];
                            setThemeExtras((x) => ({ ...x, sectionOrder: next }));
                          }}
                        >
                          <ArrowUp className="h-3.5 w-3.5" />
                        </button>
                        <button
                          className="icon-btn"
                          aria-label="Move down"
                          disabled={i === arr.length - 1}
                          onClick={() => {
                            const next = [...arr];
                            [next[i + 1], next[i]] = [next[i], next[i + 1]];
                            setThemeExtras((x) => ({ ...x, sectionOrder: next }));
                          }}
                        >
                          <ArrowDown className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </Section>




            {/* SEO & sharing */}
            <Section title="Auragram badge">
              <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-4">
                <div className="min-w-0">
                  <Label htmlFor="hide-badge" className="text-sm">Hide &quot;Made with Auragram&quot;</Label>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {canHideBadge
                      ? "Removes the Auragram badge and button from the bottom of your public AuraLink."
                      : "Available on Pro and Studio."}
                  </p>
                </div>
                {canHideBadge ? (
                  <Switch id="hide-badge" checked={hideBadge} onCheckedChange={setHideBadge} />
                ) : (
                  <button
                    type="button"
                    onClick={() => promptUpgrade("badge")}
                    className="inline-flex min-h-11 items-center rounded-full glass px-4 text-xs"
                  >
                    Upgrade
                  </button>
                )}
              </div>
            </Section>

            <Section title="SEO & sharing">
              <p className="text-xs text-muted-foreground mb-3">
                How your AuraLink appears in search results, social previews, and link unfurls.
              </p>
              <div className="grid sm:grid-cols-2 gap-3">
                <Field label="SEO title" className="sm:col-span-2">
                  <input
                    value={seoTitle}
                    onChange={(e) => setSeoTitle(e.target.value)}
                    placeholder={`${(artistName || title || "Artist Name")} | AuraLink`}
                    className="input-base"
                  />
                </Field>
                <Field label="SEO description" className="sm:col-span-2">
                  <textarea
                    value={seoDescription}
                    onChange={(e) => setSeoDescription(e.target.value)}
                    placeholder={`Listen to ${artistName || title || "[Artist Name]"}, explore Auras, and find all official music links.`}
                    rows={2}
                    className="input-base min-h-[64px] py-2"
                  />
                </Field>
                <Field label="Social preview image (optional)" className="sm:col-span-2">
                  <input
                    type="file"
                    accept="image/*"
                    onChange={(e) => onSocialImage(e.target.files?.[0] ?? null)}
                    className="block text-xs text-muted-foreground file:mr-3 file:rounded-full file:border-0 file:bg-foreground/10 file:px-3 file:py-2 file:text-xs"
                  />
                  {uploadingSocial && (
                    <div className="mt-1 text-[10px] uppercase tracking-[0.24em] text-muted-foreground">
                      Uploading…
                    </div>
                  )}
                  {!uploadingSocial && socialPreviewImage && (
                    <div className="mt-2 flex items-center gap-2">
                      <img src={socialPreviewImage} alt="Social preview" className="h-12 w-12 rounded-md object-cover ring-1 ring-foreground/15" />
                      <button
                        onClick={() => setSocialPreviewImage("")}
                        className="text-[10px] uppercase tracking-[0.24em] text-muted-foreground hover:text-foreground"
                      >
                        Remove
                      </button>
                    </div>
                  )}
                </Field>
              </div>
            </Section>

            {/* Footer actions — sit above the mobile tab bar */}
            <div className="builder-action-bar sticky z-20 mt-10 flex w-full max-w-full flex-col gap-2 rounded-2xl bg-background/90 p-2 backdrop-blur-md">
              {publishState.blockedReason && (
                <p
                  className="px-1 text-xs leading-relaxed text-muted-foreground"
                  data-testid="publish-blocked-reason"
                  role="status"
                >
                  {publishState.blockedReason}
                </p>
              )}
              <div className="flex w-full max-w-full flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
                <button
                  onClick={() => setShowPreview(true)}
                  className="lg:hidden btn-ghost min-h-11"
                >
                  <Eye className="h-4 w-4" /> Preview as fan
                </button>
                <button
                  onClick={publish}
                  disabled={!canPublish || publishing}
                  className="btn-primary min-h-11 w-full max-w-full disabled:opacity-50 disabled:cursor-not-allowed sm:ml-auto sm:w-auto"
                >
                  {publishing ? "Publishing AuraLink…" : editingId ? "Update AuraLink" : "Publish AuraLink"}
                </button>
              </div>
            </div>
          </div>

          {/* ----- Preview column ----- */}
          <aside className={showPreview ? "" : "hidden lg:block"}>
            <div className="lg:sticky lg:top-20">
              <div className="text-[10px] uppercase tracking-[0.28em] text-muted-foreground mb-2">
                Preview as fan
              </div>
              <p className="text-[10px] text-muted-foreground mb-2">
                Preview matches the signed-out artist page: only unlisted and public songs appear,
                the featured hero stays playable, and music sits above links unless you turn music-first off.
              </p>
              <div
                className="rounded-[28px] overflow-hidden ring-1 ring-foreground/10 shadow-2xl bg-black/40 mx-auto w-full max-w-[360px]"
                data-testid="preview-as-fan"
              >
                <AuraLinkView
                  page={previewPage}
                  auras={previewAuras}
                  showLogo={false}
                  social={{
                    username: profile?.username,
                    isSelf: false,
                    onFollow: () => undefined,
                  }}
                />
              </div>
            </div>
          </aside>
        </div>
      </main>
      <Footer />
    </div>
  );
}

function Section({
  title,
  action,
  children,
}: {
  title: string;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="mt-8">
      <div className="flex items-center justify-between gap-3 mb-3">
        <h2 className="font-display text-lg">{title}</h2>
        {action}
      </div>
      <div className="rounded-2xl sm:rounded-3xl border border-border/60 bg-background/30 p-3 sm:p-5">
        {children}
      </div>
    </section>
  );
}

function Field({
  label,
  children,
  className,
}: {
  label: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <label className={"block " + (className ?? "")}>
      <span className="text-[10px] uppercase tracking-[0.24em] text-muted-foreground/80 px-1">
        {label}
      </span>
      <div className="mt-1.5">{children}</div>
    </label>
  );
}
