import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { AuraLinkView } from "@/components/AuraLinkView";
import { Nav } from "@/components/Nav";
import { flags } from "@/lib/featureFlags";
import {
  resolveSampleAudioUrls,
  sampleAuraLinkPage,
  sampleSavedAuras,
} from "@/lib/sampleArtistPage";
import type { SavedAura } from "@/lib/farm";

export const Route = createFileRoute("/sample")({
  head: () => ({
    meta: [
      { title: "Sample artist page — Auragram" },
      { name: "description", content: "A labeled sample of a playable Auragram artist page." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: SampleArtistPage,
});

function SampleArtistPage() {
  const [auras, setAuras] = useState<SavedAura[] | null>(null);

  useEffect(() => {
    if (!flags.enableSampleArtistPage) return;
    let urls: Record<string, string> = {};
    let cancelled = false;
    void resolveSampleAudioUrls().then((next) => {
      urls = next;
      if (!cancelled) setAuras(sampleSavedAuras(next));
    });
    return () => {
      cancelled = true;
      Object.values(urls).forEach((url) => {
        if (url.startsWith("blob:")) URL.revokeObjectURL(url);
      });
    };
  }, []);

  if (!flags.enableSampleArtistPage) {
    return (
      <div className="min-h-screen">
        <Nav />
        <main className="mx-auto max-w-lg px-5 py-20 text-center">
          <h1 className="font-display text-3xl">Sample page unavailable</h1>
          <p className="mt-3 text-sm text-muted-foreground">
            The sample artist page stays hidden until authorized tracks are ready.
          </p>
          <Link to="/" className="mt-6 inline-flex text-sm underline-offset-4 hover:underline">
            Back home
          </Link>
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <div className="border-b border-border/60 bg-secondary/40 px-4 py-2 text-center text-xs text-secondary-foreground">
        Sample artist page · demo audio · not a real artist
      </div>
      <Nav />
      <main className="mx-auto flex max-w-lg flex-col items-center px-4 py-4">
        {auras ? (
          <AuraLinkView
            page={sampleAuraLinkPage()}
            auras={auras}
            viralFooter={false}
            hideBadge={false}
            songLinks={false}
            localAudio
          />
        ) : (
          <p className="text-sm text-muted-foreground">Preparing the sample page…</p>
        )}
        <Link
          to="/create"
          className="mt-8 inline-flex h-11 items-center rounded-full bg-aura-gradient px-5 text-sm font-medium text-primary-foreground"
        >
          Make my page
        </Link>
      </main>
    </div>
  );
}
