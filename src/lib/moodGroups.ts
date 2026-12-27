import { MOODS } from "./aura";

export const MAX_ACCEPTED_MOODS = 4;

export const LEGACY_MOODS = ["Chill", "Night Drive"] as const;

export type MoodGroupId =
  | "sound"
  | "closeness"
  | "memory"
  | "lift"
  | "edge"
  | "atmosphere"
  | "light";

export type MoodGroup = {
  id: MoodGroupId;
  label: string;
  words: readonly string[];
};

/** All 54 existing words, grouped for browsing. Original spelling is unchanged. */
export const MOOD_GROUPS: readonly MoodGroup[] = [
  { id: "sound", label: "Sound", words: ["Warm", "Dark", "Gentle", "Hypnotic", "Restless", "Electric"] },
  { id: "closeness", label: "Closeness", words: ["Intimate", "Tender", "Romantic", "Seductive", "Passionate", "Soulful", "Fragile", "Lonely"] },
  { id: "memory", label: "Memory", words: ["Nostalgic", "Reflective", "Melancholy", "Wistful", "Bittersweet", "Hopeful"] },
  { id: "lift", label: "Lift", words: ["Playful", "Energetic", "Uplifting", "Euphoric", "Blissful", "Triumphant", "Serene"] },
  { id: "edge", label: "Edge", words: ["Tense", "Anxious", "Brooding", "Mysterious", "Haunted", "Chaotic", "Raw", "Gritty"] },
  { id: "atmosphere", label: "Atmosphere", words: ["Dreamy", "Hazy", "Weightless", "Ethereal", "Heavenly", "Spiritual", "Transcendent", "Cinematic"] },
  { id: "light", label: "Light & place", words: ["Coastal", "Oceanic", "Summer", "Winter", "Midnight", "Nocturnal", "Golden", "Glowing", "Radiant", "Velvet", "Stormy"] },
];

export const GROUPED_MOODS: readonly string[] = MOOD_GROUPS.flatMap((g) => [...g.words]);

const SYNONYMS: Record<string, readonly string[]> = {
  sad: ["Melancholy", "Lonely", "Wistful"],
  unhappy: ["Melancholy", "Lonely", "Wistful"],
  blue: ["Melancholy", "Lonely", "Wistful"],
  soft: ["Gentle", "Tender", "Velvet"],
  quiet: ["Gentle", "Intimate", "Serene"],
  calm: ["Serene", "Gentle"],
  happy: ["Euphoric", "Blissful", "Playful", "Uplifting"],
  joy: ["Euphoric", "Blissful", "Uplifting"],
  angry: ["Tense", "Raw", "Gritty", "Chaotic"],
  mad: ["Tense", "Raw", "Chaotic"],
  love: ["Romantic", "Tender", "Passionate"],
  night: ["Midnight", "Nocturnal", "Dark"],
  ocean: ["Oceanic", "Coastal"],
  sea: ["Oceanic", "Coastal"],
  summer: ["Summer", "Golden", "Warm"],
  winter: ["Winter", "Fragile"],
  dark: ["Dark", "Brooding", "Midnight"],
  bright: ["Radiant", "Glowing", "Electric"],
  dream: ["Dreamy", "Ethereal", "Hazy"],
  chill: ["Serene", "Gentle", "Coastal"],
  energy: ["Energetic", "Electric", "Restless"],
  hype: ["Energetic", "Euphoric", "Electric"],
  scared: ["Anxious", "Tense", "Haunted"],
  fear: ["Anxious", "Haunted", "Tense"],
  hope: ["Hopeful", "Uplifting"],
  memory: ["Nostalgic", "Wistful", "Reflective"],
  vintage: ["Nostalgic", "Velvet"],
  sexy: ["Seductive", "Velvet", "Intimate"],
  spiritual: ["Spiritual", "Heavenly", "Transcendent"],
  epic: ["Cinematic", "Triumphant"],
  messy: ["Chaotic", "Raw", "Restless"],
  smooth: ["Velvet", "Gentle", "Soulful"],
  warm: ["Warm", "Golden", "Glowing"],
  cold: ["Winter", "Lonely", "Fragile"],
};

// Fix accidental placeholder if I typed one — keep only real MOODS.
for (const key of Object.keys(SYNONYMS)) {
  SYNONYMS[key] = SYNONYMS[key].filter((w) => (MOODS as readonly string[]).includes(w));
}

export function searchMoods(query: string): string[] {
  const q = query.trim().toLowerCase();
  if (!q) return [...GROUPED_MOODS];
  const hits = new Set<string>();
  for (const mood of GROUPED_MOODS) {
    if (mood.toLowerCase().includes(q)) hits.add(mood);
  }
  const syn = SYNONYMS[q];
  if (syn) for (const m of syn) hits.add(m);
  for (const [word, moods] of Object.entries(SYNONYMS)) {
    if (word.startsWith(q) || q.startsWith(word)) {
      for (const m of moods) hits.add(m);
    }
  }
  return GROUPED_MOODS.filter((m) => hits.has(m));
}

export function groupedSearch(query: string): MoodGroup[] {
  const hits = new Set(searchMoods(query));
  return MOOD_GROUPS.map((g) => ({
    ...g,
    words: g.words.filter((w) => hits.has(w)),
  })).filter((g) => g.words.length > 0);
}

export function isKnownMood(mood: string): boolean {
  return (MOODS as readonly string[]).includes(mood) || (LEGACY_MOODS as readonly string[]).includes(mood);
}

/** Persist only accepted ordered words. Legacy Chill / Night Drive stay intact. */
export function persistableMoodTags(moods: readonly string[] | null | undefined): string[] {
  if (!moods) return [];
  const out: string[] = [];
  for (const raw of moods) {
    const mood = typeof raw === "string" ? raw.trim() : "";
    if (!mood || out.includes(mood)) continue;
    // Keep original labels, including legacy Chill / Night Drive.
    if (mood.startsWith("{") || mood.includes("reasonCode")) continue;
    out.push(mood);
    if (out.length >= MAX_ACCEPTED_MOODS) break;
  }
  return out;
}

export function assertAllMoodsGrouped(): boolean {
  if (GROUPED_MOODS.length !== 54) return false;
  if (MOODS.length !== 54) return false;
  const grouped = new Set(GROUPED_MOODS);
  return MOODS.every((m) => grouped.has(m)) && GROUPED_MOODS.every((m) => (MOODS as readonly string[]).includes(m));
}
