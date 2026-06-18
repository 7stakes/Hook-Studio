import React, { useState, useRef, useCallback, useEffect } from "react";
import { Loader2, Sparkles } from "lucide-react";

const BASE = import.meta.env.BASE_URL?.replace(/\/$/, "") ?? "";

const POLL_INTERVAL_MS = 5000;
const MAX_POLLS = 120; // ~10 minutes at 5s intervals
const MAX_NOT_FOUND_POLLS = 3; // tolerate brief registration lag, then give up

export interface MoodGenreResult {
  moods: string[];
  genres: string[];
}

type Phase = "idle" | "uploading" | "analyzing" | "ready" | "error";
type Mode = "live" | "mock";

// Preset tags used when "Mock" mode is selected, so the panel can be demoed
// without calling Cyanite (useful when the API is rate-limited/restricted).
const MOCK_MOODS = ["dreamy", "euphoric", "nostalgic", "energetic"];
const MOCK_GENRES = ["electronicDance", "house", "ambient", "pop"];

interface AnalysisResponse {
  status:
    | "notStarted"
    | "enqueued"
    | "processing"
    | "finished"
    | "failed"
    | "notAuthorized"
    | "notFound";
  moods?: string[];
  genres?: string[];
  error?: string;
}

// Cyanite tags are camelCase enum values (e.g. "rapHipHop", "electronicDance").
// Turn them into readable labels: "rapHipHop" -> "Rap Hip Hop".
function humanizeTag(tag: string): string {
  const spaced = tag
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[_-]+/g, " ")
    .trim();
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

interface Props {
  audioFile: File | null;
  onResult?: (result: MoodGenreResult | null) => void;
}

export default function MoodGenrePanel({ audioFile, onResult }: Props) {
  const [phase, setPhase] = useState<Phase>("idle");
  const [mode, setMode] = useState<Mode>("live");
  const [moods, setMoods] = useState<string[]>([]);
  const [genres, setGenres] = useState<string[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const pollTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const runIdRef = useRef(0);

  const stopPolling = useCallback(() => {
    if (pollTimerRef.current) {
      clearTimeout(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  }, []);

  const poll = useCallback(
    async (libraryTrackId: string, runId: number, attempt: number, notFoundStreak = 0) => {
      if (runId !== runIdRef.current) return;

      if (attempt > MAX_POLLS) {
        setPhase("error");
        setErrorMsg("Analysis is taking longer than expected. Please try again.");
        return;
      }

      try {
        const res = await fetch(`${BASE}/api/cyanite/analysis/${libraryTrackId}`);
        if (runId !== runIdRef.current) return;
        if (!res.ok) throw new Error(`Status check failed (${res.status})`);
        const data = (await res.json()) as AnalysisResponse;
        if (runId !== runIdRef.current) return;

        if (data.status === "finished") {
          const m = data.moods ?? [];
          const g = data.genres ?? [];
          setMoods(m);
          setGenres(g);
          setPhase("ready");
          onResult?.({ moods: m, genres: g });
          return;
        }
        if (data.status === "failed" || data.status === "notAuthorized") {
          setPhase("error");
          setErrorMsg(data.error ?? "Analysis failed");
          return;
        }
        // `notFound` is expected for the first poll or two while Cyanite
        // registers the freshly-created track. Persistent `notFound`, however,
        // means the track is gone (e.g. cleaned up after a terminal result we
        // never received) — stop instead of polling until timeout.
        if (data.status === "notFound") {
          if (notFoundStreak + 1 >= MAX_NOT_FOUND_POLLS) {
            setPhase("error");
            setErrorMsg("Analysis is no longer available. Please try uploading again.");
            return;
          }
          pollTimerRef.current = setTimeout(
            () => poll(libraryTrackId, runId, attempt + 1, notFoundStreak + 1),
            POLL_INTERVAL_MS,
          );
          return;
        }
        // notStarted | enqueued | processing — keep waiting.
        pollTimerRef.current = setTimeout(
          () => poll(libraryTrackId, runId, attempt + 1),
          POLL_INTERVAL_MS,
        );
      } catch {
        if (runId !== runIdRef.current) return;
        // Transient error — retry a bit slower.
        pollTimerRef.current = setTimeout(
          () => poll(libraryTrackId, runId, attempt + 1),
          POLL_INTERVAL_MS * 1.5,
        );
      }
    },
    [onResult],
  );

  const start = useCallback(
    async (file: File, runId: number) => {
      setPhase("uploading");
      setErrorMsg(null);
      setMoods([]);
      setGenres([]);

      try {
        const formData = new FormData();
        formData.append("audio", file);

        const res = await fetch(`${BASE}/api/cyanite/analyze`, {
          method: "POST",
          body: formData,
        });
        if (runId !== runIdRef.current) return;
        if (!res.ok) {
          const e = (await res.json().catch(() => ({}))) as { error?: string };
          throw new Error(e.error ?? "Mood & genre analysis is unavailable right now");
        }
        const { libraryTrackId } = (await res.json()) as { libraryTrackId: string };
        if (runId !== runIdRef.current) return;

        setPhase("analyzing");
        pollTimerRef.current = setTimeout(
          () => poll(libraryTrackId, runId, 1),
          POLL_INTERVAL_MS,
        );
      } catch (err) {
        if (runId !== runIdRef.current) return;
        setPhase("error");
        setErrorMsg(err instanceof Error ? err.message : "Could not analyze the track");
      }
    },
    [poll],
  );

  // Kick off (or reset) whenever the uploaded file or mode changes.
  useEffect(() => {
    stopPolling();
    const runId = ++runIdRef.current;
    onResult?.(null);

    // Mock mode: skip Cyanite entirely and show preset tags immediately.
    if (mode === "mock") {
      setErrorMsg(null);
      setMoods(MOCK_MOODS);
      setGenres(MOCK_GENRES);
      setPhase("ready");
      onResult?.({ moods: MOCK_MOODS, genres: MOCK_GENRES });
      return;
    }

    if (!audioFile) {
      setPhase("idle");
      setMoods([]);
      setGenres([]);
      setErrorMsg(null);
      return;
    }

    void start(audioFile, runId);

    return () => {
      stopPolling();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [audioFile, mode]);

  const retry = useCallback(() => {
    if (!audioFile) return;
    stopPolling();
    const runId = ++runIdRef.current;
    void start(audioFile, runId);
  }, [audioFile, start, stopPolling]);

  return (
    <div className="col-span-3 bg-card rounded-xl border border-border p-5 flex flex-col">
      <div className="flex justify-between items-start mb-4">
        <div>
          <h3 className="font-bold text-sm">MOOD & GENRE</h3>
          <span className="text-[10px] text-muted-foreground">
            {mode === "live" ? "powered by Cyanite" : "mock data"}
          </span>
        </div>
        <div className="flex rounded-md border border-border overflow-hidden text-[10px] font-semibold">
          <button
            data-testid="button-mode-live"
            onClick={() => setMode("live")}
            className={`px-2.5 py-1 transition-colors ${
              mode === "live"
                ? "bg-gradient-accent text-white"
                : "text-muted-foreground hover:bg-accent"
            }`}
          >
            Live
          </button>
          <button
            data-testid="button-mode-mock"
            onClick={() => setMode("mock")}
            className={`px-2.5 py-1 transition-colors ${
              mode === "mock"
                ? "bg-gradient-accent text-white"
                : "text-muted-foreground hover:bg-accent"
            }`}
          >
            Mock
          </button>
        </div>
      </div>

      {/* Idle — no audio uploaded */}
      {phase === "idle" && (
        <div className="flex-1 flex flex-col items-center justify-center text-center py-8 gap-2">
          <Sparkles className="w-6 h-6 text-muted-foreground" />
          <p className="text-xs text-muted-foreground">
            Upload a track to detect its mood &amp; genre
          </p>
        </div>
      )}

      {/* Uploading / analyzing */}
      {(phase === "uploading" || phase === "analyzing") && (
        <div className="flex-1 flex flex-col items-center justify-center py-8 gap-3">
          <Loader2 className="w-6 h-6 text-primary animate-spin" />
          <p className="text-xs text-muted-foreground">
            {phase === "uploading" ? "Uploading to Cyanite…" : "Analyzing mood & genre…"}
          </p>
          {phase === "analyzing" && (
            <p className="text-[10px] text-muted-foreground text-center">
              This can take a minute or two.
            </p>
          )}
        </div>
      )}

      {/* Error */}
      {phase === "error" && (
        <div className="flex-1 flex flex-col items-center justify-center py-8 gap-3 text-center">
          <p className="text-xs text-destructive">{errorMsg ?? "Something went wrong"}</p>
          <button
            data-testid="button-retry-mood-genre"
            onClick={retry}
            disabled={!audioFile}
            className="px-4 py-1.5 border border-border hover:bg-accent rounded text-xs font-medium disabled:opacity-40"
          >
            Try again
          </button>
        </div>
      )}

      {/* Ready */}
      {phase === "ready" && (
        <div className="flex-1">
          {moods.length > 0 ? (
            <div className="flex flex-wrap gap-2 mb-6" data-testid="list-moods">
              {moods.map((m) => (
                <span
                  key={m}
                  className="px-3 py-1 bg-accent rounded-full text-xs font-medium"
                >
                  {humanizeTag(m)}
                </span>
              ))}
            </div>
          ) : (
            <p className="text-xs text-muted-foreground mb-6">No mood tags returned.</p>
          )}

          <h4 className="text-xs font-bold text-muted-foreground mb-3 tracking-wider">
            GENRE CLASSIFICATION
          </h4>
          {genres.length > 0 ? (
            <div className="flex flex-wrap gap-2" data-testid="list-genres">
              {genres.map((g, i) => (
                <span
                  key={g}
                  className={`px-3 py-1 rounded-full text-xs font-medium ${
                    i === 0 ? "bg-gradient-accent text-white" : "bg-accent"
                  }`}
                >
                  {humanizeTag(g)}
                </span>
              ))}
            </div>
          ) : (
            <p className="text-xs text-muted-foreground">No genre tags returned.</p>
          )}
        </div>
      )}
    </div>
  );
}
