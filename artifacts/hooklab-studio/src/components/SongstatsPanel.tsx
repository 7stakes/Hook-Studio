import { useEffect, useState } from "react";
import { Loader2, AlertCircle, TrendingUp, TrendingDown, ExternalLink, BarChart3 } from "lucide-react";

const BASE = import.meta.env.BASE_URL?.replace(/\/$/, "") ?? "";

interface SpotifyStats {
  streams_total: number | null;
  popularity: number | null;
  playlists_total: number | null;
  playlist_reach_total: number | null;
  charts_total: number | null;
}

interface TrackStats {
  found: true;
  songstats_track_id: string | null;
  title: string | null;
  artists: string[];
  release_date: string | null;
  site_url: string | null;
  avatar: string | null;
  spotify: SpotifyStats | null;
  tiktok: { videos_total: number | null; views_total: number | null; engagement_rate: number | null } | null;
  youtube: { views_total: number | null } | null;
  shazam: { count: number | null } | null;
  total_playlists: number;
  total_charts: number;
  trend: { window_days: number; streams_delta: number; streams_pct: number } | null;
}

type StatsResponse = TrackStats | { found: false };

interface SongstatsPanelProps {
  spotifyTrackId: string | null;
  isrc: string | null;
  trackName: string | null;
}

type Phase = "idle" | "loading" | "ready" | "notfound" | "error";

function compact(n: number | null | undefined): string {
  if (n === null || n === undefined) return "—";
  if (n >= 1_000_000_000) return `${(n / 1_000_000_000).toFixed(1)}B`;
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(Math.round(n));
}

const MOCK_STATS: TrackStats = {
  found: true,
  songstats_track_id: "mock-track",
  title: "Musicathon 2026 Rocks!!!",
  artists: ["Demo Artist"],
  release_date: "2025-02-14",
  site_url: "https://songstats.com",
  avatar: null,
  spotify: {
    streams_total: 12_400_000,
    popularity: 78,
    playlists_total: 1_240,
    playlist_reach_total: 8_900_000,
    charts_total: 42,
  },
  tiktok: { videos_total: 18_500, views_total: 34_200_000, engagement_rate: 6.4 },
  youtube: { views_total: 5_600_000 },
  shazam: { count: 213_000 },
  total_playlists: 1_240,
  total_charts: 42,
  trend: { window_days: 28, streams_delta: 1_850_000, streams_pct: 17.5 },
};

export default function SongstatsPanel({ spotifyTrackId, isrc, trackName }: SongstatsPanelProps) {
  const [phase, setPhase] = useState<Phase>("idle");
  const [data, setData] = useState<TrackStats | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [mode, setMode] = useState<"live" | "mock">("live");

  const identifier = spotifyTrackId || isrc;

  useEffect(() => {
    if (mode === "mock") {
      return;
    }

    if (!identifier) {
      setPhase("idle");
      setData(null);
      setError(null);
      return;
    }

    let cancelled = false;
    const controller = new AbortController();

    (async () => {
      setPhase("loading");
      setError(null);
      try {
        const res = await fetch(`${BASE}/api/songstats/track-stats`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(
            spotifyTrackId ? { spotify_track_id: spotifyTrackId } : { isrc },
          ),
          signal: controller.signal,
        });
        const json = (await res.json().catch(() => null)) as StatsResponse | { error?: string } | null;
        if (cancelled) return;

        if (!res.ok || !json) {
          const msg = (json && "error" in json && json.error) || "Market data is temporarily unavailable";
          setError(msg);
          setPhase("error");
          return;
        }
        if (!("found" in json) || json.found === false) {
          setData(null);
          setPhase("notfound");
          return;
        }
        setData(json);
        setPhase("ready");
      } catch (e) {
        if (cancelled || (e instanceof DOMException && e.name === "AbortError")) return;
        setError("Could not reach the market data service");
        setPhase("error");
      }
    })();

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [identifier, spotifyTrackId, isrc, mode]);

  const isMock = mode === "mock";
  const effPhase: Phase = isMock ? "ready" : phase;
  const effData = isMock ? MOCK_STATS : data;
  const trend = effData?.trend ?? null;
  const trendUp = trend ? trend.streams_pct >= 0 : true;

  return (
    <div className="col-span-4 bg-card rounded-xl border border-border p-5" data-testid="songstats-panel">
      <div className="flex justify-between items-center mb-4">
        <h3 className="font-bold text-sm">TREND &amp; MARKET INSIGHTS</h3>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setMode((m) => (m === "live" ? "mock" : "live"))}
            data-testid="button-toggle-songstats-mock"
            title="Demo toggle: switch between live Songstats data and a sample dataset"
            className={`text-[10px] font-medium px-2 py-0.5 rounded-full border transition-colors ${
              isMock
                ? "border-primary/50 bg-primary/15 text-primary"
                : "border-border text-muted-foreground hover:bg-accent"
            }`}
          >
            {isMock ? "Mock" : "Live"}
          </button>
          <span className="text-[10px] text-muted-foreground">powered by Songstats</span>
        </div>
      </div>

      {effPhase === "idle" && (
        <div className="flex flex-col items-center justify-center text-center gap-2 py-10 px-2" data-testid="songstats-idle">
          <BarChart3 className="w-5 h-5 text-muted-foreground" />
          <p className="text-xs text-muted-foreground">
            Identify a released track (above) to see its real streaming, playlist, and chart performance.
          </p>
        </div>
      )}

      {effPhase === "loading" && (
        <div className="flex flex-col items-center justify-center text-muted-foreground text-xs gap-2 py-10" data-testid="songstats-loading">
          <Loader2 className="w-5 h-5 animate-spin" />
          Loading market data…
        </div>
      )}

      {effPhase === "error" && (
        <div className="flex flex-col items-center justify-center text-center text-xs text-muted-foreground gap-2 py-10 px-2" data-testid="songstats-error">
          <AlertCircle className="w-5 h-5 text-rose-400" />
          {error}
        </div>
      )}

      {effPhase === "notfound" && (
        <div className="flex flex-col items-center justify-center text-center gap-2 py-10 px-2" data-testid="songstats-notfound">
          <BarChart3 className="w-5 h-5 text-muted-foreground" />
          <p className="text-xs text-muted-foreground">
            No market data is available for{trackName ? ` "${trackName}"` : " this track"} yet — it may be unreleased or
            not yet tracked by Songstats.
          </p>
        </div>
      )}

      {effPhase === "ready" && effData && (
        <div data-testid="songstats-data">
          <div className="flex justify-between items-start mb-4">
            <div>
              <div className="text-xs text-muted-foreground mb-1">SPOTIFY STREAMS</div>
              <div className="text-lg font-bold text-primary" data-testid="text-streams">
                {compact(effData.spotify?.streams_total)}
              </div>
            </div>
            <div className="text-right">
              <div className="text-xs text-muted-foreground mb-1">POPULARITY</div>
              <div className="text-lg font-bold text-emerald-400" data-testid="text-popularity">
                {effData.spotify?.popularity ?? "—"}
                <span className="text-xs text-muted-foreground font-normal">/100</span>
              </div>
            </div>
          </div>

          {trend && (
            <div
              className={`flex items-center gap-1.5 text-xs font-medium mb-4 ${trendUp ? "text-emerald-400" : "text-rose-400"}`}
              data-testid="text-trend"
            >
              {trendUp ? <TrendingUp className="w-3.5 h-3.5" /> : <TrendingDown className="w-3.5 h-3.5" />}
              {trendUp ? "+" : ""}
              {compact(Math.abs(trend.streams_delta))} streams ({trend.streams_pct > 0 ? "+" : ""}
              {trend.streams_pct}%) over {trend.window_days}d
            </div>
          )}

          <div className="grid grid-cols-2 gap-3 mb-4">
            <Stat label="Playlists" value={compact(effData.total_playlists)} />
            <Stat label="Chart Entries" value={compact(effData.total_charts)} />
            <Stat label="TikTok Views" value={compact(effData.tiktok?.views_total)} />
            <Stat label="Shazams" value={compact(effData.shazam?.count)} />
          </div>

          {effData.site_url && (
            <a
              href={effData.site_url}
              target="_blank"
              rel="noopener noreferrer"
              data-testid="link-full-report"
              className="w-full py-2 border border-border hover:bg-accent rounded text-xs font-medium flex items-center justify-center gap-1.5"
            >
              View Full Report
              <ExternalLink className="w-3 h-3" />
            </a>
          )}
        </div>
      )}
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="bg-accent/50 rounded-lg px-3 py-2">
      <div className="text-[10px] text-muted-foreground mb-0.5 uppercase tracking-wider">{label}</div>
      <div className="text-sm font-bold">{value}</div>
    </div>
  );
}
