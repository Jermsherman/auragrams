// The Auragram assistant: a signed-in artist types a request, the server adds
// their own catalog and last-7-days numbers, and the model answers in plain
// text plus up to three in-app actions from a fixed list.

import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  ASSISTANT_ACTION_IDS,
  MAX_ASSISTANT_HISTORY,
  MAX_ASSISTANT_MESSAGE_CHARS,
  sanitizeActions,
  type AssistantReply,
} from "./assistant";

const InputSchema = z.object({
  messages: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        content: z.string().trim().min(1).max(MAX_ASSISTANT_MESSAGE_CHARS),
      }),
    )
    .min(1)
    .max(MAX_ASSISTANT_HISTORY),
});

const SYSTEM_PROMPT = `You are Auragram's assistant for independent artists and producers.
Auragram's promise: it handles the parts of music the artist doesn't want to do, so they can keep making music.

What Auragram can do today:
- Turn an uploaded song into a living visual identity called an Aura (create_aura).
- Keep saved Auras in My Auras, each Draft, Unlisted or Public (my_auras).
- Build an AuraLink: a public music page with playable Auras and streaming links (build_auralink).
- Discover other artists, follow, react and comment (discover).
- A full guide (guide).
- Plans (plans): Free ($0: 3 saved Auras, 1 AuraLink, 10 assistant messages a day, 7 days of insights), Pro ($9 a month or $79 a year: unlimited Auras, 3 AuraLinks, badge removal, 90 days of insights, 100 messages a day) and Studio ($24 a month or $199 a year: unlimited AuraLinks and artist identities, all-time insights, 500 messages a day). Billing is under Plan & billing in the account menu.

You can also help directly in this chat with writing and planning: captions, bios, release plans, checklists, pitch emails, ideas.

Not available yet (say so plainly, in one short sentence, if asked; never pretend): fan email capture, pre-saves, video export, scheduling posts, distribution to streaming services, royalties or split sheets, sending emails or posting on the artist's behalf.

Rules:
- Use the artist's data below when relevant; never invent numbers, songs or results.
- Be warm, concrete and brief: under 180 words unless asked for a longer piece of writing.
- Plain text only. No markdown symbols. Use short lines or numbered lines for lists.
- Suggest at most three actions, only when they truly help the request.`;

export const askAuragram = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((raw: unknown) => InputSchema.parse(raw))
  .handler(async ({ data, context }): Promise<AssistantReply> => {
    const last = data.messages[data.messages.length - 1];
    if (!last || last.role !== "user") return { ok: false, error: "Ask a question to get started." };

    const { supabase, userId } = context;

    // Count this message against the plan's daily allowance before any model call.
    const { data: gate, error: gateError } = await supabase.rpc("consume_assistant_message");
    if (gateError || !gate || typeof gate !== "object" || Array.isArray(gate)) {
      console.error("[askAuragram] usage check failed", gateError);
      return { ok: false, error: "Auragram couldn't answer just now. Please try again." };
    }
    if (gate["allowed"] !== true) {
      return {
        ok: false,
        limitReached: true,
        error: `You've used today's ${String(gate["limit"])} assistant messages. They reset at midnight UTC, or you can upgrade for more.`,
      };
    }

    // Artist context, read as the signed-in user so access rules still apply.
    let contextText = "The artist has not saved anything yet.";
    try {
      const { data: profile } = await supabase
        .from("profiles")
        .select("id, display_name, username")
        .eq("auth_user_id", userId)
        .maybeSingle();
      if (profile) {
        const [aurasRes, linksRes] = await Promise.all([
          supabase
            .from("auras")
            .select("track_title, status, mood_tags, detected_key, created_at", { count: "exact" })
            .eq("user_id", profile.id)
            .order("created_at", { ascending: false })
            .limit(12),
          supabase.from("auralinks").select("id, title, slug").eq("user_id", profile.id).limit(5),
        ]);
        const auras = aurasRes.data ?? [];
        const links = linksRes.data ?? [];
        const lines: string[] = [];
        lines.push(`Artist: ${profile.display_name ?? profile.username ?? "unnamed"}`);
        lines.push(`Saved Auras: ${aurasRes.count ?? auras.length}`);
        for (const a of auras) {
          const moods = Array.isArray(a.mood_tags) ? a.mood_tags.slice(0, 3).join(", ") : "";
          lines.push(
            `- "${a.track_title ?? "Untitled"}" (${a.status}${moods ? `; ${moods}` : ""}${a.detected_key ? `; key ${a.detected_key}` : ""})`,
          );
        }
        if (links.length === 0) {
          lines.push("AuraLink: none built yet.");
        } else {
          const since = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
          const ids = links.map((l) => l.id);
          const countOf = async (eventType: string) => {
            const { count } = await supabase
              .from("page_events")
              .select("id", { count: "exact", head: true })
              .in("page_id", ids)
              .eq("event_type", eventType)
              .gte("created_at", since);
            return count ?? 0;
          };
          const [views, plays, clicks, shares] = await Promise.all([
            countOf("view"),
            countOf("aura_play"),
            countOf("link_click"),
            countOf("share"),
          ]);
          lines.push(`AuraLinks: ${links.map((l) => l.title ?? l.slug).join(", ")}`);
          lines.push(
            `Last 7 days on AuraLink: ${views} page views, ${plays} Aura plays, ${clicks} link clicks, ${shares} shares.`,
          );
        }
        contextText = lines.join("\n");
      }
    } catch (error) {
      console.error("[askAuragram] context load failed", error);
    }

    try {
      const { streamResponse } = await import("@lovable.dev/ai-gateway");
      const stream = await streamResponse({
        model: "openai/gpt-6.1-sol",
        instructions: `${SYSTEM_PROMPT}\n\nArtist data:\n${contextText}`,
        input: data.messages.map((m) => ({ role: m.role, content: m.content })),
        text: {
          format: {
            type: "json_schema",
            name: "assistant_reply",
            strict: true,
            schema: {
              type: "object",
              additionalProperties: false,
              required: ["reply", "actions"],
              properties: {
                reply: { type: "string" },
                actions: { type: "array", items: { type: "string", enum: ASSISTANT_ACTION_IDS } },
              },
            },
          },
        },
      });

      let raw = "";
      for await (const event of stream) {
        if (event.type === "response.output_text.delta") raw += event.delta;
      }
      const parsed = JSON.parse(raw) as { reply?: unknown; actions?: unknown };
      const reply = typeof parsed.reply === "string" ? parsed.reply.trim() : "";
      if (!reply) return { ok: false, error: "Auragram couldn't answer that. Try rephrasing." };
      return { ok: true, reply, actions: sanitizeActions(parsed.actions) };
    } catch (error) {
      const { GatewayError } = await import("@lovable.dev/ai-gateway");
      if (error instanceof GatewayError) {
        console.error("[askAuragram] gateway", error.code, error.httpStatus);
        if (error.httpStatus === 402) return { ok: false, error: "The assistant is out of credits right now." };
        if (error.httpStatus === 429) return { ok: false, error: "The assistant is busy. Try again in a moment." };
      } else {
        console.error("[askAuragram] failed", error);
      }
      return { ok: false, error: "Auragram couldn't answer just now. Please try again." };
    }
  });
