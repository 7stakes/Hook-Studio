import React, { useState, useRef, useCallback } from "react";
import { Download, Play, Pause, Loader2, Zap, PackageOpen } from "lucide-react";
import { StepBadge } from "@/components/StepBadge";

const BASE = import.meta.env.BASE_URL?.replace(/\/$/, "") ?? "";

interface StemTrack {
  stem: string;
  task_id: string;
  status: "queued" | "processing" | "success" | "error";
  stemUrl?: string;
  backUrl?: string;
  error?: string;
}

const STEM_CONFIG: Record<string, { label: string; letter: string; color: string; waveColor: string; points: string }> = {
  vocals:          { label: "Vocals",      letter: "V", color: "text-pink-400",   waveColor: "#f472b6", points: "0,5 8,2 16,7 24,3 32,6 40,1 48,8 56,4 64,7 72,2 80,6 88,3 96,5 100,5" },
  drum:            { label: "Drums",       letter: "D", color: "text-orange-400", waveColor: "#fb923c", points: "0,5 6,1 12,8 18,1 24,8 30,2 36,7 42,1 48,8 54,2 60,7 66,1 72,8 80,5 100,5" },
  bass:            { label: "Bass",        letter: "B", color: "text-yellow-400", waveColor: "#facc15", points: "0,5 12,3 24,7 36,2 48,6 60,3 72,7 84,4 92,6 96,5 100,5" },
  electric_guitar: { label: "Instruments", letter: "I", color: "text-cyan-400",   waveColor: "#22d3ee", points: "0,5 10,2 20,8 30,3 40,7 50,1 60,8 70,4 80,6 90,2 100,5" },
};

interface Props {
  audioFile: File | null;
  onVocalStem?: (url: string | null) => void;
}

export default function StemsPanel({ audioFile, onVocalStem }: Props) {
  const [phase, setPhase] = useState<"idle" | "uploading" | "splitting" | "processing" | "done" | "error">("idle");
  const [stems, setStems] = useState<StemTrack[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [zipping, setZipping] = useState(false);

  const pollTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const playingRef = useRef<{ stem: string; audio: HTMLAudioElement } | null>(null);
  const [playingStem, setPlayingStem] = useState<string | null>(null);

  React.useEffect(() => {
    const vocals = stems.find((s) => s.stem === "vocals");
    onVocalStem?.(vocals?.status === "success" && vocals.stemUrl ? vocals.stemUrl : null);
  }, [stems, onVocalStem]);

  React.useEffect(() => {
    onVocalStem?.(null);
  }, [audioFile, onVocalStem]);

  const stopPolling = useCallback(() => {
    if (pollTimerRef.current) {
      clearTimeout(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  }, []);

  const pollCheck = useCallback(async (tasks: StemTrack[]) => {
    const pending = tasks.filter((t) => t.status === "queued" || t.status === "processing");
    if (!pending.length) return;

    try {
      const res = await fetch(`${BASE}/api/stems/check`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ task_ids: pending.map((t) => t.task_id) }),
      });
      if (!res.ok) throw new Error(`Check failed: ${res.status}`);

      // LALAL.AI response shape:
      // { result: { [task_id]: { status: "queued|processing|success|error", result: { tracks: [{type:"stem"|"back", url, label}] } } } }
      const envelope = (await res.json()) as {
        result: Record<string, {
          status: string;
          result?: { tracks?: Array<{ type: string; label: string; url: string }> };
          error?: string;
        }>;
      };
      const taskMap = envelope.result ?? {};

      const updated = tasks.map((t): StemTrack => {
        const taskResult = taskMap[t.task_id];
        if (!taskResult) return t;

        if (taskResult.status === "success" && taskResult.result?.tracks) {
          const stemTrack = taskResult.result.tracks.find((tr) => tr.type === "stem");
          const backTrack = taskResult.result.tracks.find((tr) => tr.type === "back");
          return { ...t, status: "success", stemUrl: stemTrack?.url, backUrl: backTrack?.url };
        }
        if (taskResult.status === "error") return { ...t, status: "error", error: taskResult.error ?? "Processing failed" };
        if (taskResult.status === "processing") return { ...t, status: "processing" };
        return t;
      });

      setStems(updated);

      const allDone = updated.every((t) => t.status === "success" || t.status === "error");
      if (allDone) {
        setPhase("done");
      } else {
        pollTimerRef.current = setTimeout(() => pollCheck(updated), 4000);
      }
    } catch (err) {
      pollTimerRef.current = setTimeout(() => pollCheck(tasks), 6000);
    }
  }, []);

  const handleAnalyze = useCallback(async () => {
    if (!audioFile) return;
    stopPolling();
    setErrorMsg(null);
    setStems([]);
    setPhase("uploading");

    try {
      // 1. Upload to our backend proxy
      const formData = new FormData();
      formData.append("audio", audioFile);

      const uploadRes = await fetch(`${BASE}/api/stems/upload`, {
        method: "POST",
        body: formData,
      });
      if (!uploadRes.ok) {
        const e = await uploadRes.json().catch(() => ({ error: "Upload failed" }));
        throw new Error(e.error ?? "Upload failed");
      }
      const { source_id } = (await uploadRes.json()) as { source_id: string };

      setPhase("splitting");

      // 2. Start split tasks
      const splitRes = await fetch(`${BASE}/api/stems/split`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ source_id }),
      });
      if (!splitRes.ok) {
        const e = await splitRes.json().catch(() => ({ error: "Split failed" }));
        throw new Error(e.error ?? "Split failed");
      }
      const { tasks } = (await splitRes.json()) as { tasks: Array<{ stem: string; task_id: string }> };

      const stemTracks: StemTrack[] = tasks.map((t) => ({ ...t, status: "queued" }));
      setStems(stemTracks);
      setPhase("processing");

      // 3. Start polling
      pollTimerRef.current = setTimeout(() => pollCheck(stemTracks), 5000);
    } catch (err) {
      setPhase("error");
      setErrorMsg(err instanceof Error ? err.message : "Unknown error");
    }
  }, [audioFile, stopPolling, pollCheck]);

  const handleDownloadAll = useCallback(async () => {
    const ready = stems.filter((s) => s.status === "success" && s.stemUrl);
    if (!ready.length) return;
    setZipping(true);
    try {
      const payload = ready.map((s) => ({
        name: STEM_CONFIG[s.stem]?.label.toLowerCase() ?? s.stem,
        url: s.stemUrl!,
      }));
      const res = await fetch(`${BASE}/api/stems/zip`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ stems: payload }),
      });
      if (!res.ok) throw new Error("ZIP failed");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "hooklab-stems.zip";
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      // silent — individual download links still work
    } finally {
      setZipping(false);
    }
  }, [stems]);

  const togglePlay = useCallback((stem: string, url: string) => {
    if (playingRef.current) {
      playingRef.current.audio.pause();
      const wasThis = playingRef.current.stem === stem;
      playingRef.current = null;
      setPlayingStem(null);
      if (wasThis) return;
    }
    const audio = new Audio(url);
    audio.addEventListener("ended", () => { playingRef.current = null; setPlayingStem(null); });
    audio.play();
    playingRef.current = { stem, audio };
    setPlayingStem(stem);
  }, []);

  // ── Render helpers ────────────────────────────────────────────────────────

  const isActive = phase !== "idle";

  // Only the vocal stem is separated (see api-server stems route) — it is all the
  // app needs, and a single stem saves LALAL.AI processing minutes.
  const stemOrder = ["vocals"];

  return (
    <div className="col-span-3 bg-card rounded-xl border border-border p-5 flex flex-col">
      <div className="flex justify-between items-center mb-4">
        <h3 className="font-bold text-sm flex items-center gap-2">
          <StepBadge n={3} /> VOCAL ISOLATION
        </h3>
        <span className="text-[10px] text-muted-foreground">powered by LALAL.AI</span>
      </div>

      {/* Analyze button — show when idle or error */}
      {(phase === "idle" || phase === "error") && (
        <div className="mb-4">
          {phase === "error" && errorMsg && (
            <p className="text-xs text-destructive mb-2">{errorMsg}</p>
          )}
          <button
            data-testid="button-analyze-stems"
            onClick={handleAnalyze}
            disabled={!audioFile}
            className="w-full py-2 bg-gradient-accent text-white rounded text-xs font-bold flex items-center justify-center gap-2 disabled:opacity-40 disabled:cursor-not-allowed hover:opacity-90 transition-opacity"
          >
            <Zap className="w-3.5 h-3.5" />
            {audioFile ? "Isolate Vocals" : "Upload audio first"}
          </button>
          {!audioFile && (
            <p className="text-[10px] text-muted-foreground text-center mt-1">Upload an audio file to isolate the vocal stem</p>
          )}
        </div>
      )}

      {/* Upload / split progress */}
      {(phase === "uploading" || phase === "splitting") && (
        <div className="flex flex-col items-center justify-center py-6 gap-3">
          <Loader2 className="w-6 h-6 text-primary animate-spin" />
          <p className="text-xs text-muted-foreground">
            {phase === "uploading" ? "Uploading to LALAL.AI…" : "Queuing stem separation tasks…"}
          </p>
        </div>
      )}

      {/* Per-stem rows — shown while processing or done */}
      {(phase === "processing" || phase === "done") && (
        <div className="space-y-3 flex-1">
          {stemOrder.map((stemKey) => {
            const cfg = STEM_CONFIG[stemKey];
            const track = stems.find((s) => s.stem === stemKey);
            const isPlaying = playingStem === stemKey;

            return (
              <div key={stemKey} className="flex items-center gap-2.5">
                <div className={`w-6 h-6 rounded flex items-center justify-center text-xs font-bold bg-accent shrink-0 ${cfg.color}`}>
                  {cfg.letter}
                </div>
                <span className="text-sm font-medium w-20 shrink-0">{cfg.label}</span>

                {/* Mini waveform / spinner */}
                <div className="flex-1 h-5 relative">
                  {(!track || track.status === "queued" || track.status === "processing") ? (
                    <div className="flex items-center gap-1 h-full">
                      <Loader2 className="w-3 h-3 animate-spin text-muted-foreground" />
                      <span className="text-[10px] text-muted-foreground">
                        {!track || track.status === "queued" ? "Queued…" : "Processing…"}
                      </span>
                    </div>
                  ) : track.status === "error" ? (
                    <span className="text-[10px] text-destructive">Failed</span>
                  ) : (
                    <svg preserveAspectRatio="none" viewBox="0 0 100 10" className="w-full h-full fill-none" strokeWidth="1.2">
                      <polyline points={cfg.points} stroke={cfg.waveColor} />
                    </svg>
                  )}
                </div>

                {/* Play button */}
                <button
                  data-testid={`button-play-stem-${stemKey}`}
                  onClick={() => track?.stemUrl && togglePlay(stemKey, track.stemUrl)}
                  disabled={!track?.stemUrl}
                  className={`w-6 h-6 rounded text-xs font-bold flex items-center justify-center transition-colors shrink-0
                    ${track?.stemUrl ? "bg-accent hover:bg-primary/20" : "bg-accent/40 cursor-not-allowed opacity-40"}`}
                >
                  {isPlaying ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3 ml-px" />}
                </button>

                {/* Download button */}
                {track?.stemUrl ? (
                  <a
                    href={track.stemUrl}
                    download
                    target="_blank"
                    rel="noreferrer"
                    data-testid={`link-download-stem-${stemKey}`}
                    className="w-6 h-6 rounded bg-accent hover:bg-accent/80 flex items-center justify-center shrink-0"
                  >
                    <Download className="w-3 h-3" />
                  </a>
                ) : (
                  <div className="w-6 h-6 rounded bg-accent/40 flex items-center justify-center shrink-0 opacity-40">
                    <Download className="w-3 h-3" />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Idle / default mock stems (no audio uploaded) */}
      {phase === "idle" && (
        <div className="space-y-3 flex-1 opacity-40 pointer-events-none">
          {stemOrder.map((stemKey) => {
            const cfg = STEM_CONFIG[stemKey];
            return (
              <div key={stemKey} className="flex items-center gap-2.5">
                <div className={`w-6 h-6 rounded flex items-center justify-center text-xs font-bold bg-accent shrink-0 ${cfg.color}`}>{cfg.letter}</div>
                <span className="text-sm font-medium w-20 shrink-0">{cfg.label}</span>
                <div className="flex-1 h-5 relative">
                  <svg preserveAspectRatio="none" viewBox="0 0 100 10" className="w-full h-full fill-none" strokeWidth="1.2">
                    <polyline points={cfg.points} stroke={cfg.waveColor} />
                  </svg>
                </div>
                <div className="w-6 h-6 rounded bg-accent text-xs font-bold flex items-center justify-center shrink-0">S</div>
                <div className="w-6 h-6 rounded bg-accent flex items-center justify-center shrink-0"><Download className="w-3 h-3" /></div>
              </div>
            );
          })}
        </div>
      )}

      {/* Download all — shown when at least one stem is done */}
      {phase === "done" && stems.some((s) => s.status === "success") && (
        <button
          onClick={handleDownloadAll}
          disabled={zipping}
          className="w-full mt-4 py-2 bg-gradient-accent text-white rounded text-xs font-bold flex items-center justify-center gap-2 hover:opacity-90 transition-opacity disabled:opacity-60"
        >
          {zipping ? (
            <><Loader2 className="w-3.5 h-3.5 animate-spin" /> Zipping…</>
          ) : (
            <><PackageOpen className="w-3.5 h-3.5" /> Download Vocal Stem (.zip)</>
          )}
        </button>
      )}

      {/* Re-analyze button after done */}
      {phase === "done" && (
        <button
          onClick={handleAnalyze}
          disabled={!audioFile}
          className="w-full mt-2 py-1.5 border border-border hover:bg-accent rounded text-xs text-muted-foreground"
        >
          Re-analyze
        </button>
      )}
    </div>
  );
}
