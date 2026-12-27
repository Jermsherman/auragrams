import { useNavigate } from "@tanstack/react-router";
import { useRef, useState } from "react";
import { ArrowRight, UploadCloud } from "lucide-react";
import {
  LANDING_AUDIO_ACCEPT,
  LANDING_AUDIO_FORMATS,
  validateLandingFile,
} from "@/lib/landingFilePick";
import { LANDING_PRIMARY_CTA, LANDING_RIGHTS_NOTE } from "@/lib/landingCopy";

export function LandingUpload() {
  const navigate = useNavigate();
  const inputRef = useRef<HTMLInputElement>(null);
  const pickGen = useRef(0);
  const [drag, setDrag] = useState(false);
  const [busy, setBusy] = useState(false);
  const [pendingName, setPendingName] = useState<string | null>(null);
  const [error, setError] = useState<{ name: string; message: string } | null>(null);

  const openPicker = () => {
    inputRef.current?.click();
  };

  const hand = async (file: File | undefined | null) => {
    if (!file) return;
    const gen = ++pickGen.current;
    setBusy(true);
    setPendingName(file.name);
    setError(null);
    const result = await validateLandingFile(file);
    if (gen !== pickGen.current) return;
    setBusy(false);
    setPendingName(null);
    if (!result.ok) {
      setError({ name: result.name, message: result.message });
      return;
    }
    const { setLandingFile } = await import("@/lib/landingHandoff");
    if (gen !== pickGen.current) return;
    setLandingFile(result.file);
    navigate({ to: "/create" });
  };

  return (
    <div className="flex w-full max-w-md flex-col items-center gap-2 lg:items-start">
      <input
        ref={inputRef}
        type="file"
        accept={LANDING_AUDIO_ACCEPT}
        className="sr-only"
        data-testid="landing-file-input"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          void hand(file);
        }}
      />
      <button
        type="button"
        data-testid="landing-upload"
        onClick={openPicker}
        disabled={busy}
        className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-full bg-aura-gradient px-6 text-sm font-medium text-primary-foreground shadow-[0_0_50px_-10px_oklch(0.7_0.2_310/0.9)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:w-auto"
      >
        {busy ? "Checking file…" : LANDING_PRIMARY_CTA} <ArrowRight className="h-4 w-4" />
      </button>
      {pendingName && (
        <p className="text-center text-xs text-muted-foreground lg:text-left" data-testid="landing-file-name">
          Checking {pendingName}
        </p>
      )}
      <p className="text-center text-[11px] leading-relaxed text-muted-foreground lg:text-left">
        {LANDING_RIGHTS_NOTE} {LANDING_AUDIO_FORMATS}
      </p>
      {error && (
        <div
          role="alert"
          data-testid="landing-file-error"
          className="w-full rounded-2xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-left text-sm"
        >
          <p className="font-medium text-foreground">{error.name}</p>
          <p className="mt-1 text-muted-foreground">{error.message}</p>
          <button
            type="button"
            className="mt-2 text-sm text-foreground underline-offset-4 hover:underline"
            onClick={openPicker}
          >
            Replace
          </button>
        </div>
      )}
      <button
        type="button"
        onClick={openPicker}
        onDragOver={(e) => {
          e.preventDefault();
          setDrag(true);
        }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDrag(false);
          void hand(e.dataTransfer.files?.[0]);
        }}
        className={`mt-1 hidden w-full cursor-pointer items-center gap-3 rounded-2xl px-4 py-3 text-left transition-all glass press-depth [@media(hover:hover)_and_(pointer:fine)]:flex ${
          drag ? "scale-[1.01] ring-2 ring-primary/70 shadow-[0_0_54px_-20px_var(--aura-pink)]" : "hover:border-foreground/20"
        }`}
      >
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full glass">
          <UploadCloud className="h-4 w-4 text-foreground/85" />
        </span>
        <span className="min-w-0">
          <span className="block text-sm text-foreground/90">Or drop a song here</span>
          <span className="mt-0.5 block text-[11px] leading-relaxed text-muted-foreground">
            MP3, WAV, or another audio file from this computer.
          </span>
        </span>
      </button>
    </div>
  );
}
