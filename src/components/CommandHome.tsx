import { useRef, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { ArrowUp, Loader2, Paperclip, Sparkles } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { askAuragram } from "@/lib/assistant.functions";
import {
  ASSISTANT_ACTIONS,
  ASSISTANT_SUGGESTIONS,
  MAX_ASSISTANT_HISTORY,
  MAX_ASSISTANT_MESSAGE_CHARS,
  type AssistantActionId,
  type AssistantMessage,
} from "@/lib/assistant";
import { usePlan } from "@/hooks/usePlan";
import { PLANS, PLAN_LIMITS } from "@/lib/plans";
import { promptUpgrade } from "@/lib/upgradePrompt";

type Turn = AssistantMessage & { actions?: AssistantActionId[]; failed?: boolean };

/** Signed-in front door: one calm prompt that starts anything Auragram can do. */
export function CommandHome({ name }: { name?: string | null }) {
  const navigate = useNavigate();
  const ask = useServerFn(askAuragram);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const { usage, plan, refresh } = usePlan();

  const send = async (raw: string) => {
    const content = raw.trim().slice(0, MAX_ASSISTANT_MESSAGE_CHARS);
    if (!content || busy) return;
    const next: Turn[] = [...turns.filter((t) => !t.failed), { role: "user", content }];
    setTurns(next);
    setText("");
    setBusy(true);
    try {
      const { data: sess } = await supabase.auth.getSession();
      const token = sess.session?.access_token;
      if (!token) throw new Error("signed out");
      const res = await ask({
        data: {
          messages: next
            .slice(-MAX_ASSISTANT_HISTORY)
            .map((t) => ({ role: t.role, content: t.content.slice(0, MAX_ASSISTANT_MESSAGE_CHARS) })),
        },
        headers: { Authorization: `Bearer ${token}` },
      });
      setTurns((cur) => [
        ...cur,
        res.ok
          ? { role: "assistant", content: res.reply, actions: res.actions }
          : { role: "assistant", content: res.error, failed: true },
      ]);
      if (!res.ok && res.limitReached) promptUpgrade("assistant");
      void refresh();
    } catch {
      setTurns((cur) => [
        ...cur,
        { role: "assistant", content: "Auragram couldn't answer just now. Please try again.", failed: true },
      ]);
    } finally {
      setBusy(false);
    }
  };

  const handFile = async (f: File | undefined | null) => {
    if (!f) return;
    if (!f.type.startsWith("audio/") && !/\.(mp3|wav|m4a|aac|ogg|webm|flac)$/i.test(f.name)) return;
    const { setLandingFile } = await import("@/lib/landingHandoff");
    setLandingFile(f);
    navigate({ to: "/create" });
  };

  const empty = turns.length === 0;

  return (
    <section aria-labelledby="command-home-title" className="mx-auto w-full max-w-2xl px-5 sm:px-8 pt-8 pb-10 sm:pt-16 sm:pb-14">
      <div className="text-center">
        <h1 id="command-home-title" className="font-display text-3xl sm:text-5xl font-semibold tracking-tight leading-[1.08]">
          {name ? `What are we making, ${name}?` : "What are we making today?"}
        </h1>
        <p className="mt-3 text-sm sm:text-base text-muted-foreground">
          Auragram handles the parts of music you don&apos;t want to do, so you can keep making music.
        </p>
      </div>

      {!empty && (
        <div className="mt-7 space-y-3" aria-live="polite">
          {turns.map((t, i) => (
            <div key={i} className={t.role === "user" ? "flex justify-end" : "flex justify-start"}>
              <div
                className={
                  t.role === "user"
                    ? "max-w-[85%] rounded-2xl rounded-br-md glass-strong px-4 py-2.5 text-sm"
                    : `max-w-[92%] rounded-2xl rounded-bl-md glass-card px-4 py-3 text-sm leading-relaxed ${t.failed ? "text-destructive" : "text-foreground/90"}`
                }
              >
                <p className="whitespace-pre-wrap break-words">{t.content}</p>
                {t.actions && t.actions.length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {t.actions.map((id) => (
                      <Link
                        key={id}
                        to={ASSISTANT_ACTIONS[id].to}
                        className="inline-flex min-h-11 items-center rounded-full bg-aura-gradient px-4 text-xs font-medium text-primary-foreground"
                      >
                        {ASSISTANT_ACTIONS[id].label}
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ))}
          {busy && (
            <div className="flex justify-start">
              <div className="glass-card rounded-2xl rounded-bl-md px-4 py-3 text-sm text-muted-foreground inline-flex items-center gap-2">
                <Loader2 className="h-4 w-4 animate-spin" /> Thinking…
              </div>
            </div>
          )}
        </div>
      )}

      <form
        className="mt-6 glass-hero hairline-aura rounded-3xl p-2.5 sm:p-3"
        onSubmit={(e) => {
          e.preventDefault();
          void send(text);
        }}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          void handFile(e.dataTransfer.files?.[0]);
        }}
      >
        <label htmlFor="command-home-input" className="sr-only">
          Ask Auragram
        </label>
        <textarea
          id="command-home-input"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              void send(text);
            }
          }}
          rows={2}
          maxLength={MAX_ASSISTANT_MESSAGE_CHARS}
          placeholder="Drop a song or tell Auragram what you need…"
          className="w-full resize-none bg-transparent px-3 pt-2 text-base placeholder:text-muted-foreground/70 outline-hidden"
        />
        <div className="flex items-center justify-between gap-2 px-1">
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="inline-flex min-h-11 items-center gap-2 rounded-full glass px-4 text-xs text-foreground/85 press-depth"
          >
            <Paperclip className="h-4 w-4" /> Add a song
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="audio/*"
            className="hidden"
            onChange={(e) => void handFile(e.target.files?.[0])}
          />
          <button
            type="submit"
            disabled={busy || !text.trim()}
            aria-label="Send"
            className="grid h-11 w-11 place-items-center rounded-full bg-aura-gradient text-primary-foreground press-depth disabled:opacity-40"
          >
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <ArrowUp className="h-4 w-4" />}
          </button>
        </div>
      </form>

      {usage && (
        <p className="mt-3 text-center text-xs text-muted-foreground" data-testid="plan-usage-line">
          <Link to="/billing" className="hover:text-foreground transition-colors">
            {PLANS[plan].name} plan ·{" "}
            {PLAN_LIMITS[plan].auras === null ? `${usage.auras} Auras` : `${usage.auras} of ${PLAN_LIMITS[plan].auras} Auras`} ·{" "}
            {usage.assistantUsed} of {PLAN_LIMITS[plan].assistant_daily} messages today
          </Link>
        </p>
      )}

      {empty && (
        <div className="mt-4 flex flex-wrap justify-center gap-2">
          <Link
            to="/create"
            className="inline-flex min-h-11 items-center gap-1.5 rounded-full glass px-4 text-xs text-foreground/90 press-depth"
          >
            <Sparkles className="h-3.5 w-3.5" /> Make an Aura
          </Link>
          {ASSISTANT_SUGGESTIONS.map((s) => (
            <button
              key={s.label}
              type="button"
              onClick={() => void send(s.prompt)}
              className="inline-flex min-h-11 items-center rounded-full glass px-4 text-xs text-foreground/90 press-depth"
            >
              {s.label}
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
