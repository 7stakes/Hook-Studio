import { Loader2, Sparkles, AlertCircle } from "lucide-react";
import type { HookScore } from "@workspace/api-client-react";
import { StepBadge } from "@/components/StepBadge";

// The hook-score response is generated from the OpenAPI contract. `comparison`
// and `reminiscentOf` are populated only when a reference profile is set
// (empty strings otherwise).
export type HookScoreResult = HookScore;

interface HookScorePanelProps {
  result: HookScoreResult | null;
  loading: boolean;
  error: string | null;
  canAnalyze: boolean;
  onAnalyze: () => void;
}

const CIRCUMFERENCE = 283; // 2 * pi * r, r = 45

function scoreTone(score: number): string {
  if (score >= 80) return "text-emerald-400 bg-emerald-400/10";
  if (score >= 60) return "text-primary bg-primary/10";
  if (score >= 40) return "text-amber-400 bg-amber-400/10";
  return "text-rose-400 bg-rose-400/10";
}

export default function HookScorePanel({ result, loading, error, canAnalyze, onAnalyze }: HookScorePanelProps) {
  const offset = result ? CIRCUMFERENCE * (1 - result.score / 100) : CIRCUMFERENCE;

  return (
    <div className="col-span-3 bg-card rounded-xl border border-border p-5 flex flex-col items-center">
      <div className="flex justify-between items-center mb-4 w-full">
        <h3 className="font-bold text-sm flex items-center gap-2">
          <StepBadge n={5} /> OVERALL HOOK SCORE
        </h3>
        <span className="text-[10px] text-muted-foreground">AI rated</span>
      </div>

      {loading && (
        <div className="flex-1 flex flex-col items-center justify-center text-muted-foreground text-xs gap-2 py-10" data-testid="hook-loading">
          <Loader2 className="w-5 h-5 animate-spin" />
          Analyzing the hook…
        </div>
      )}

      {!loading && error && (
        <div className="flex-1 flex flex-col items-center justify-center text-center text-xs text-muted-foreground gap-2 py-8 px-2" data-testid="hook-error">
          <AlertCircle className="w-5 h-5 text-rose-400" />
          {error}
          <button
            onClick={onAnalyze}
            disabled={!canAnalyze}
            className="mt-2 px-3 py-1.5 rounded bg-primary/10 border border-primary/30 text-primary text-xs font-medium hover:bg-primary/20 disabled:opacity-40"
          >
            Try again
          </button>
        </div>
      )}

      {!loading && !error && !result && (
        <div className="flex-1 flex flex-col items-center justify-center text-center gap-3 py-8 px-2">
          <p className="text-xs text-muted-foreground">
            {canAnalyze
              ? "Lyrics are ready — analyze the hook to get an AI-rated score."
              : "Pull the lyrics first (above) to analyze the hook."}
          </p>
          <button
            data-testid="button-analyze-hook"
            onClick={onAnalyze}
            disabled={!canAnalyze}
            className="px-4 py-2 rounded-md bg-gradient-accent text-white text-xs font-bold flex items-center gap-1.5 hover:opacity-90 disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <Sparkles className="w-3.5 h-3.5" />
            Analyze Hook
          </button>
        </div>
      )}

      {!loading && !error && result && (
        <>
          <div className="relative w-32 h-32 mb-4 mt-2">
            <svg className="w-full h-full transform -rotate-90" viewBox="0 0 100 100">
              <circle cx="50" cy="50" r="45" fill="none" stroke="currentColor" strokeWidth="8" className="text-accent" />
              <circle
                cx="50"
                cy="50"
                r="45"
                fill="none"
                stroke="url(#scoreGrad)"
                strokeWidth="8"
                strokeLinecap="round"
                strokeDasharray={CIRCUMFERENCE}
                strokeDashoffset={offset}
                className="drop-shadow-[0_0_8px_rgba(255,45,120,0.5)] transition-[stroke-dashoffset] duration-700"
              />
              <defs>
                <linearGradient id="scoreGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#ff2d78" />
                  <stop offset="100%" stopColor="#8b5cf6" />
                </linearGradient>
              </defs>
            </svg>
            <div className="absolute inset-0 flex items-center justify-center flex-col">
              <span className="text-3xl font-bold" data-testid="text-hook-score">{result.score}</span>
              <span className="text-[10px] text-muted-foreground">/100</span>
            </div>
          </div>

          <div className={`text-sm font-bold px-4 py-1 rounded-full ${scoreTone(result.score)}`} data-testid="text-hook-label">
            {result.label}
          </div>

          {result.reminiscentOf?.trim() && (
            <p
              className="text-[11px] text-primary/90 italic text-center mt-2 px-2 leading-snug"
              data-testid="text-reminiscent-of"
            >
              {result.reminiscentOf}
            </p>
          )}

          {result.hookLine?.trim() && (
            <div className="w-full mt-3 rounded-lg border border-border bg-accent/40 px-3 py-2">
              <p className="text-[10px] uppercase tracking-wide text-muted-foreground font-semibold mb-0.5">
                Scored hook
              </p>
              <p className="text-xs text-foreground/90 whitespace-pre-wrap leading-snug" data-testid="text-scored-hook">
                “{result.hookLine.trim()}”
              </p>
              <p className="text-[10px] text-muted-foreground mt-1.5 leading-snug">
                Not the hook? Pick it in the Lyrics panel and re-analyze.
              </p>
            </div>
          )}

          <div className="mb-5" />


          <div className="w-full space-y-2 text-sm">
            {([
              ["Catchiness", result.subscores.catchiness],
              ["Emotional Impact", result.subscores.emotionalImpact],
              ["Repetition", result.subscores.repetition],
              ["Remix Potential", result.subscores.remixPotential],
            ] as const).map(([label, value]) => (
              <div key={label} className="flex justify-between items-center">
                <span className="text-muted-foreground">{label}</span>
                <span className={`font-medium ${label === "Remix Potential" ? "text-primary" : ""}`}>{value}</span>
              </div>
            ))}
          </div>

          <button
            data-testid="button-reanalyze-hook"
            onClick={onAnalyze}
            disabled={!canAnalyze}
            className="mt-5 w-full py-2 border border-border hover:bg-accent rounded text-xs font-medium disabled:opacity-40"
          >
            Re-analyze
          </button>
        </>
      )}
    </div>
  );
}
