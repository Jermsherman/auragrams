import type { AuraLinkPage } from "@/lib/auralink";
import type { SavedAura } from "@/lib/farm";
import { PLANET_LOOKS } from "@/lib/planetAura";
import { defaultPlanetVisualStyle } from "@/lib/visualStyle";

/** Swap in authorized recordings later by replacing `audio` with a file URL. */
export type SampleTrackAudio =
  | { kind: "synth"; recipe: "midnight" | "cyan" }
  | { kind: "file"; url: string };

export type SampleTrack = {
  id: string;
  title: string;
  note: string;
  durationSeconds: number;
  lookId: string;
  audio: SampleTrackAudio;
};

export const SAMPLE_ARTIST = {
  name: "Night Room",
  title: "Two songs to try",
  note: "I kept the first take.",
  description: "Press Play when you want to hear a song.",
};

export const SAMPLE_TRACKS: SampleTrack[] = [
  {
    id: "sample-midnight",
    title: "Midnight Drive",
    note: "I kept the first take.",
    durationSeconds: 10,
    lookId: "sunset",
    audio: { kind: "synth", recipe: "midnight" },
  },
  {
    id: "sample-cyan",
    title: "Cyan Hour",
    note: "A second song on the same page.",
    durationSeconds: 10,
    lookId: "glacier",
    audio: { kind: "synth", recipe: "cyan" },
  },
];

export function sampleAuraLinkPage(): AuraLinkPage {
  const now = Date.now();
  return {
    id: "sample-artist-page",
    createdAt: now,
    updatedAt: now,
    title: SAMPLE_ARTIST.title,
    artistName: SAMPLE_ARTIST.name,
    handleSlug: "sample",
    description: SAMPLE_ARTIST.description,
    mode: "mixed",
    selectedAuraIds: SAMPLE_TRACKS.map((track) => track.id),
    featuredAuraId: SAMPLE_TRACKS[0]?.id,
    streamingLinks: [],
    socialLinks: [],
    customLinks: [],
    theme: {
      name: "midnight",
      mode: "preset",
      preset: "midnight",
      sectionOrder: ["auras", "profile", "socials", "streaming", "custom"],
    },
    visibility: "unlisted",
  };
}

export function sampleSavedAuras(urls: Record<string, string>): SavedAura[] {
  return SAMPLE_TRACKS.map((track, index) => {
    const look = PLANET_LOOKS.find((item) => item.id === track.lookId) ?? PLANET_LOOKS[index] ?? PLANET_LOOKS[0];
    return {
      id: track.id,
      createdAt: Date.now(),
      trackTitle: track.title,
      artistName: SAMPLE_ARTIST.name,
      artistHandle: "sample",
      sourceType: "upload",
      moodTags: [],
      auraName: track.title,
      auraDescription: track.note,
      energyLevel: 0,
      palette: "nostalgic",
      seed: look.seed,
      songNote: track.note,
      audioPublicUrl: urls[track.id],
      audioDurationSeconds: track.durationSeconds,
      hasUploadedAudio: true,
      coreShape: "sphere",
      visualStyle: defaultPlanetVisualStyle({
        seed: look.seed,
        palette: "nostalgic",
        settings: look.settings,
      }),
      colors: {
        primary: look.colors[0],
        secondary: look.colors[1],
        accent: look.colors[2],
        shadow: "#120814",
        glow: look.colors[0],
        particle: look.colors[1],
        swatches: [...look.colors],
      },
    };
  });
}

function writeString(view: DataView, offset: number, value: string) {
  for (let i = 0; i < value.length; i++) view.setUint8(offset + i, value.charCodeAt(i));
}

/** Tiny mono WAV so the sample page can play without shipping a music file. */
export function synthesizeSampleWav(recipe: "midnight" | "cyan", seconds = 10, sampleRate = 22050): Blob {
  const frames = Math.floor(seconds * sampleRate);
  const dataSize = frames * 2;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);
  writeString(view, 0, "RIFF");
  view.setUint32(4, 36 + dataSize, true);
  writeString(view, 8, "WAVE");
  writeString(view, 12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeString(view, 36, "data");
  view.setUint32(40, dataSize, true);
  const root = recipe === "midnight" ? 196 : 261.63;
  for (let i = 0; i < frames; i++) {
    const t = i / sampleRate;
    const beat = t * (recipe === "midnight" ? 1.6 : 2.1);
    const env = 0.18 + 0.12 * Math.sin(beat * Math.PI * 2);
    const tone =
      Math.sin(2 * Math.PI * root * t) * 0.45 +
      Math.sin(2 * Math.PI * root * 1.5 * t) * 0.18 +
      Math.sin(2 * Math.PI * (recipe === "midnight" ? 62 : 84) * t) * 0.22;
    const hat = (Math.sin(i * 12.9898) * 43758.5453) % 1;
    const sample = Math.max(-1, Math.min(1, tone * env + hat * 0.03));
    view.setInt16(44 + i * 2, Math.round(sample * 28000), true);
  }
  return new Blob([buffer], { type: "audio/wav" });
}

export async function resolveSampleAudioUrls(): Promise<Record<string, string>> {
  const urls: Record<string, string> = {};
  for (const track of SAMPLE_TRACKS) {
    if (track.audio.kind === "file") {
      urls[track.id] = track.audio.url;
      continue;
    }
    urls[track.id] = URL.createObjectURL(synthesizeSampleWav(track.audio.recipe, track.durationSeconds));
  }
  return urls;
}
