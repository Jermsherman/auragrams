import { createFileRoute, Link } from "@tanstack/react-router";
import { Nav } from "@/components/Nav";
import { Footer } from "@/components/Footer";
import { ArrowRight, Palette, Link2, Share2, ScanLine, Sparkles, ShieldCheck } from "lucide-react";

export const Route = createFileRoute("/for-artists")({
  head: () => ({
    meta: [
      { title: "Auragram for Artists — A visual identity for every release" },
      {
        name: "description",
        content:
          "Upload a song, shape its Aura, and share a playable song page or artist page.",
      },
      { property: "og:title", content: "Auragram for Artists" },
      {
        property: "og:description",
        content:
          "Turn every release into a shareable visual identity. One song, one Aura, forever.",
      },
      { property: "og:type", content: "website" },
      { property: "og:url", content: "https://auragrams.lovable.app/for-artists" },
      { name: "twitter:card", content: "summary" },
    ],
    links: [{ rel: "canonical", href: "https://auragrams.lovable.app/for-artists" }],
  }),
  component: ForArtistsPage,
});

const BENEFITS: Array<{ Icon: typeof Palette; title: string; body: string }> = [
  {
    Icon: Palette,
    title: "Every release gets a living Aura",
    body: "Upload the mix and get a visual that moves with the song. You choose moods, a core shape, and the artist note people see.",
  },
  {
    Icon: ShieldCheck,
    title: "The same song keeps the same Aura",
    body: "The same file and choices make the same base look. Change moods, the core shape, or other Aura style choices when you want a different presentation.",
  },
  {
    Icon: Link2,
    title: "An artist page with songs people can play",
    body: "Put playable songs next to your streaming links. Built for bios, DMs, stories, and release posts.",
  },
  {
    Icon: ScanLine,
    title: "Share the song, the page, or the artwork",
    body: "Copy a song link, share your artist page, send someone to a moment in the track, or save artwork.",
  },
  {
    Icon: Sparkles,
    title: "Track details stay separate from your words",
    body: "Tempo and key are estimates from the recording. Moods and the artist note are yours to keep, edit, or leave off.",
  },
  {
    Icon: Share2,
    title: "Links that preview cleanly",
    body: "Public song pages and artist pages include a title, description, and artwork when you share them into an app or feed.",
  },
];

function ForArtistsPage() {
  return (
    <div className="min-h-screen flex flex-col">
      <Nav />
      <main className="flex-1">
        <section className="mx-auto max-w-3xl px-5 sm:px-8 pt-14 sm:pt-20 pb-10 text-center">
          <div className="inline-flex items-center gap-2 rounded-full glass px-3 h-7 text-[10px] uppercase tracking-[0.28em] text-muted-foreground">
            For artists
          </div>
          <h1 className="mt-5 font-display text-4xl sm:text-6xl leading-[1.05] tracking-tight">
            Give every release <br />
            <span className="text-aura-gradient">its own living identity.</span>
          </h1>
          <p className="mt-5 text-muted-foreground text-base sm:text-lg max-w-xl mx-auto">
            Upload a song, shape its Aura, and share a playable page.
            Start with one track. Save it when you are ready, then put it on
            your artist page with the rest of your links.
          </p>
          <div className="mt-8 flex flex-col sm:flex-row gap-3 justify-center">
            <Link
              to="/create"
              className="inline-flex items-center justify-center gap-2 rounded-full px-6 h-12 text-sm font-medium text-primary-foreground bg-aura-gradient shadow-[0_0_40px_-10px_oklch(0.7_0.2_310/0.9)]"
            >
              Upload a song <ArrowRight className="h-4 w-4" />
            </Link>
            <Link
              to="/auralink/create"
              className="inline-flex items-center justify-center gap-2 rounded-full px-6 h-12 text-sm font-medium glass-strong"
            >
              <Link2 className="h-4 w-4" /> Build an AuraLink
            </Link>
            <Link
              to="/pricing"
              className="inline-flex items-center justify-center gap-2 rounded-full px-6 h-12 text-sm font-medium glass"
            >
              See plans
            </Link>
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-5 sm:px-8 pb-16">
          <div className="grid sm:grid-cols-2 gap-4">
            {BENEFITS.map(({ Icon, title, body }) => (
              <div key={title} className="glass rounded-2xl p-6 sm:p-7">
                <Icon className="h-5 w-5 text-foreground/80" />
                <h3 className="mt-4 font-display text-lg sm:text-xl">{title}</h3>
                <p className="mt-2 text-sm text-muted-foreground leading-relaxed">
                  {body}
                </p>
              </div>
            ))}
          </div>
        </section>

        <section className="mx-auto max-w-3xl px-5 sm:px-8 pb-24 text-center">
          <div className="rounded-3xl glass-strong p-8 sm:p-12">
            <div className="text-[10px] uppercase tracking-[0.32em] text-muted-foreground">
              Our promise
            </div>
            <p className="mt-4 font-display text-2xl sm:text-3xl leading-snug">
              We monetize presentation and ownership — never results.
            </p>
            <p className="mt-4 text-sm text-muted-foreground max-w-md mx-auto">
              No better odds. No trait rerolls. No random packs. No paid rarity.
              What your song reveals is what your song reveals.
            </p>
            <Link
              to="/create"
              className="mt-8 inline-flex items-center justify-center gap-2 rounded-full px-6 h-12 text-sm font-medium text-primary-foreground bg-aura-gradient"
            >
              Start with your first track <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </section>
      </main>
      <Footer />
    </div>
  );
}
