import { useEffect, useRef, useState } from "react";
import { Play, Pause, Loader2, Volume2 } from "lucide-react";
import type { HookScoreResult } from "./HookScorePanel";

const BASE = import.meta.env.BASE_URL?.replace(/\/$/, "") ?? "";

interface CreativeDirectorPanelProps {
  result: HookScoreResult | null;
  loading: boolean;
}

export default function CreativeDirectorPanel({ result, loading }: CreativeDirectorPanelProps) {
  const [ttsState, setTtsState] = useState<"idle" | "loading" | "playing">("idle");
  const [ttsError, setTtsError] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const urlRef = useRef<string | null>(null);

  const cleanup = () => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
    }
    if (urlRef.current) {
      URL.revokeObjectURL(urlRef.current);
      urlRef.current = null;
    }
  };

  useEffect(() => cleanup, []);

  // Reset audio when the analysis changes.
  useEffect(() => {
    cleanup();
    setTtsState("idle");
    setTtsError(null);
  }, [result?.summary]);

  const togglePlay = async () => {
    if (!result?.summary || ttsState === "loading") return;

    if (ttsState === "playing") {
      audioRef.current?.pause();
      setTtsState("idle");
      return;
    }

    if (audioRef.current && urlRef.current) {
      await audioRef.current.play();
      setTtsState("playing");
      return;
    }

    setTtsState("loading");
    setTtsError(null);
    try {
      const res = await fetch(`${BASE}/api/tts`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: result.summary }),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(body.error || `Request failed (${res.status})`);
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      urlRef.current = url;
      const audio = new Audio(url);
      audioRef.current = audio;
      audio.addEventListener("ended", () => setTtsState("idle"));
      await audio.play();
      setTtsState("playing");
    } catch (e) {
      cleanup();
      setTtsState("idle");
      setTtsError(e instanceof Error ? e.message : "Could not play the summary");
    }
  };

  return (
    <div className="col-span-4 bg-card rounded-xl border border-border p-5">
      <div className="flex justify-between items-center mb-4">
        <h3 className="font-bold text-sm">AI CREATIVE DIRECTOR</h3>
        <span className="text-[10px] text-muted-foreground">powered by ElevenLabs</span>
      </div>

      {loading && (
        <div className="flex items-center gap-2 text-muted-foreground text-xs py-6 justify-center" data-testid="director-loading">
          <Loader2 className="w-4 h-4 animate-spin" /> Writing creative direction…
        </div>
      )}

      {!loading && !result && (
        <div className="flex items-center gap-3 text-xs text-muted-foreground py-6">
          <Volume2 className="w-5 h-5 shrink-0 opacity-50" />
          <p>Analyze the hook to get spoken creative direction for your remix.</p>
        </div>
      )}

      {!loading && result && (
        <>
          <div className="flex gap-4">
            <button
              data-testid="button-play-advice"
              onClick={togglePlay}
              className="w-12 h-12 rounded-full bg-accent flex items-center justify-center shrink-0 hover:bg-accent/80 transition-colors"
              aria-label={ttsState === "playing" ? "Pause advice" : "Play advice"}
            >
              {ttsState === "loading" ? (
                <Loader2 className="w-5 h-5 text-primary animate-spin" />
              ) : ttsState === "playing" ? (
                <Pause className="w-5 h-5 text-primary" />
              ) : (
                <Play className="w-5 h-5 ml-0.5 text-primary" />
              )}
            </button>
            <p className="text-sm text-muted-foreground leading-relaxed italic" data-testid="text-director-summary">
              "{result.summary}"
            </p>
          </div>

          {result.comparison?.trim() && (
            <div
              className="mt-4 rounded-lg border border-primary/25 bg-primary/5 px-3 py-2"
              data-testid="text-director-comparison"
            >
              <div className="text-[10px] font-bold text-primary tracking-wider mb-1">VS. REFERENCE</div>
              <p className="text-xs text-foreground/80 leading-relaxed">{result.comparison}</p>
            </div>
          )}

          {result.suggestions.length > 0 && (
            <ul className="mt-4 space-y-1.5" data-testid="list-suggestions">
              {result.suggestions.map((s, i) => (
                <li key={i} className="text-xs text-foreground/80 flex gap-2">
                  <span className="text-primary">›</span>
                  <span>{s}</span>
                </li>
              ))}
            </ul>
          )}

          {ttsError && <p className="mt-3 text-[11px] text-rose-400" data-testid="text-tts-error">{ttsError}</p>}
        </>
      )}
    </div>
  );
}
