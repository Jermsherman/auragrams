// Client-safe contract for the Auragram assistant ("front door").
// The assistant may only point at things the app really does today; anything
// outside this list is dropped before it reaches the screen.

export const ASSISTANT_ACTIONS = {
  create_aura: { label: "Make an Aura", to: "/create" },
  my_auras: { label: "Open My Auras", to: "/farm" },
  build_auralink: { label: "Build my AuraLink", to: "/auralink/create" },
  discover: { label: "Explore Discover", to: "/discover" },
  guide: { label: "Read the guide", to: "/faq" },
  plans: { label: "See plans", to: "/pricing" },
} as const;

export type AssistantActionId = keyof typeof ASSISTANT_ACTIONS;
export const ASSISTANT_ACTION_IDS = Object.keys(ASSISTANT_ACTIONS) as AssistantActionId[];

export type AssistantMessage = { role: "user" | "assistant"; content: string };
export type AssistantReply =
  | { ok: true; reply: string; actions: AssistantActionId[] }
  | { ok: false; error: string; limitReached?: true };

export const MAX_ASSISTANT_MESSAGE_CHARS = 2000;
export const MAX_ASSISTANT_HISTORY = 10;

/** Keep only known actions, de-duplicated, at most three. */
export function sanitizeActions(raw: unknown): AssistantActionId[] {
  if (!Array.isArray(raw)) return [];
  const out: AssistantActionId[] = [];
  for (const item of raw) {
    if (typeof item !== "string") continue;
    if (!(ASSISTANT_ACTION_IDS as string[]).includes(item)) continue;
    const id = item as AssistantActionId;
    if (!out.includes(id)) out.push(id);
    if (out.length === 3) break;
  }
  return out;
}

export const ASSISTANT_SUGGESTIONS: Array<{ label: string; prompt: string }> = [
  { label: "Plan my release", prompt: "Help me plan the release of my next single, week by week." },
  { label: "Write captions", prompt: "Write three short social captions for my newest song." },
  { label: "How did last week go?", prompt: "How did my AuraLink do over the last 7 days, and what should I do next?" },
  { label: "What should I do next?", prompt: "Looking at my Auras, what is the single most useful thing I should do next?" },
];
