import { Router, type IRouter } from "express";
import { z } from "zod/v4";

const router: IRouter = Router();

const SS_BASE = "https://api.songstats.com/enterprise/v1";

export function getSongstatsKey(): string {
  const k = process.env.SONGSTATS_API_KEY;
  if (!k) throw new Error("SONGSTATS_API_KEY not configured");
  return k;
}

// At least one track identifier is required to look a track up on Songstats.
const trackStatsRequest = z
  .object({
    spotify_track_id: z.string().trim().min(1).max(64).optional(),
    isrc: z.string().trim().min(1).max(32).optional(),
  })
  .refine((v) => !!v.spotify_track_id || !!v.isrc, {
    message: "spotify_track_id or isrc is required",
  });

export class SongstatsError extends Error {
  constructor(
    message: string,
    readonly httpStatus: number,
  ) {
    super(message);
  }
}

// Songstats returns 404 with a clear message when a track is not in its DB.
export class TrackNotFound extends Error {}

type SongstatsEnvelope<T> = { result: string; message: string } & T;

async function fetchSongstats<T>(path: string, key: string, call: string): Promise<SongstatsEnvelope<T>> {
  let res: Response;
  try {
    res = await fetch(`${SS_BASE}${path}`, { headers: { apikey: key, Accept: "application/json" } });
  } catch {
    throw new SongstatsError("Could not reach Songstats", 502);
  }

  if (res.status === 404) throw new TrackNotFound();
  if (res.status === 401 || res.status === 403) {
    throw new SongstatsError("Songstats authentication failed — check the API key", 502);
  }
  if (res.status === 429) {
    throw new SongstatsError("Songstats rate limit reached — try again shortly", 429);
  }
  if (!res.ok) {
    throw new SongstatsError(`Songstats ${call} failed (status ${res.status})`, 502);
  }

  let json: SongstatsEnvelope<T>;
  try {
    json = (await res.json()) as SongstatsEnvelope<T>;
  } catch {
    throw new SongstatsError("Songstats returned an invalid response", 502);
  }
  return json;
}

// Coerce Songstats numeric fields (sometimes strings like "5466719338.0") to numbers.
function num(v: unknown): number | null {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string") {
    const n = Number(v);
    if (Number.isFinite(n)) return n;
  }
  return null;
}

interface StatSource {
  source: string;
  data: Record<string, unknown>;
}

interface TrackInfo {
  track_info?: {
    songstats_track_id?: string;
    title?: string;
    avatar?: string;
    site_url?: string;
    release_date?: string;
    artists?: Array<{ name?: string }>;
  };
}

interface HistoryEntry {
  date: string;
  streams_total?: number;
}

function buildIdentifierQuery(id: { type: "spotify_track_id" | "isrc"; value: string }): string {
  return new URLSearchParams({ [id.type]: id.value }).toString();
}

// Compute a real streams trend from the Spotify history: change over the most
// recent ~28-day window. Returns null when there is not enough history.
function computeTrend(history: HistoryEntry[]): {
  window_days: number;
  streams_delta: number;
  streams_pct: number;
} | null {
  const points = history
    .map((h) => ({ date: h.date, streams: num(h.streams_total) }))
    .filter((p): p is { date: string; streams: number } => p.streams !== null)
    .sort((a, b) => a.date.localeCompare(b.date));

  if (points.length < 2) return null;

  const latest = points[points.length - 1];
  const windowDays = 28;
  const startIdx = Math.max(0, points.length - 1 - windowDays);
  const start = points[startIdx];

  const delta = latest.streams - start.streams;
  const pct = start.streams > 0 ? (delta / start.streams) * 100 : 0;
  return {
    window_days: points.length - 1 - startIdx,
    streams_delta: delta,
    streams_pct: Math.round(pct * 10) / 10,
  };
}

function normalize(stats: StatSource[], info: TrackInfo["track_info"], history: HistoryEntry[]) {
  const by = (src: string): Record<string, unknown> => stats.find((s) => s.source === src)?.data ?? {};

  const sp = by("spotify");
  const tt = by("tiktok");
  const yt = by("youtube");
  const sz = by("shazam");

  const spotify =
    Object.keys(sp).length > 0
      ? {
          streams_total: num(sp.streams_total),
          popularity: num(sp.popularity_current),
          playlists_total: num(sp.playlists_total),
          playlist_reach_total: num(sp.playlist_reach_total),
          charts_total: num(sp.charts_total),
        }
      : null;

  const tiktok =
    Object.keys(tt).length > 0
      ? {
          videos_total: num(tt.videos_total),
          views_total: num(tt.views_total),
          engagement_rate: num(tt.engagement_rate_total),
        }
      : null;

  const youtube =
    Object.keys(yt).length > 0
      ? { views_total: num(yt.video_views_total) ?? num(yt.views_total) }
      : null;

  const shazam = Object.keys(sz).length > 0 ? { count: num(sz.shazams_total) } : null;

  // Sum current playlist + chart presence across every source that reports it.
  let totalPlaylists = 0;
  let totalCharts = 0;
  for (const s of stats) {
    totalPlaylists += num(s.data.playlists_current) ?? 0;
    totalCharts += num(s.data.charts_current) ?? 0;
  }

  return {
    found: true as const,
    songstats_track_id: info?.songstats_track_id ?? null,
    title: info?.title ?? null,
    artists: (info?.artists ?? []).map((a) => a.name).filter((n): n is string => !!n),
    release_date: info?.release_date ?? null,
    site_url: info?.site_url ?? null,
    avatar: info?.avatar ?? null,
    spotify,
    tiktok,
    youtube,
    shazam,
    total_playlists: totalPlaylists,
    total_charts: totalCharts,
    trend: computeTrend(history),
  };
}

// Load and normalize all market data for one identifier. Throws TrackNotFound
// when Songstats has no record for it, or SongstatsError on upstream failure.
export async function loadStats(
  req: { log: typeof import("../lib/logger").logger },
  key: string,
  id: { type: "spotify_track_id" | "isrc"; value: string },
): Promise<ReturnType<typeof normalize>> {
  const query = buildIdentifierQuery(id);

  const [info, stats] = await Promise.all([
    fetchSongstats<TrackInfo>(`/tracks/info?${query}`, key, "tracks/info"),
    fetchSongstats<{ stats?: StatSource[] }>(`/tracks/stats?${query}`, key, "tracks/stats"),
  ]);

  // History powers the real streams trend; treat its failure as non-fatal.
  let history: HistoryEntry[] = [];
  try {
    const hist = await fetchSongstats<{ stats?: Array<{ source: string; data?: { history?: HistoryEntry[] } }> }>(
      `/tracks/historic_stats?${query}&source=spotify`,
      key,
      "tracks/historic_stats",
    );
    history = hist.stats?.find((s) => s.source === "spotify")?.data?.history ?? [];
  } catch (e) {
    if (!(e instanceof TrackNotFound)) req.log.warn({ err: e }, "Songstats historic_stats unavailable");
  }

  return normalize(stats.stats ?? [], info.track_info, history);
}

// POST /api/songstats/track-stats — real market data for an identified track.
router.post("/songstats/track-stats", async (req, res): Promise<void> => {
  const parsed = trackStatsRequest.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "spotify_track_id or isrc is required" });
    return;
  }

  // Prefer the Spotify ID, but fall back to the ISRC if the track isn't found
  // under it (the two identifiers can resolve different Songstats records).
  const identifiers: Array<{ type: "spotify_track_id" | "isrc"; value: string }> = [];
  if (parsed.data.spotify_track_id) identifiers.push({ type: "spotify_track_id", value: parsed.data.spotify_track_id });
  if (parsed.data.isrc) identifiers.push({ type: "isrc", value: parsed.data.isrc });

  try {
    const key = getSongstatsKey();

    let payload: ReturnType<typeof normalize> | null = null;
    for (let i = 0; i < identifiers.length; i++) {
      try {
        payload = await loadStats(req, key, identifiers[i]);
        break;
      } catch (e) {
        // Try the next identifier on a not-found; rethrow everything else.
        if (e instanceof TrackNotFound && i < identifiers.length - 1) continue;
        throw e;
      }
    }

    if (!payload) {
      res.json({ found: false });
      return;
    }

    req.log.info({ track: payload.title }, "Songstats stats fetched");
    res.json(payload);
  } catch (err) {
    if (err instanceof TrackNotFound) {
      req.log.info("Track not found on Songstats");
      res.json({ found: false });
      return;
    }
    if (err instanceof SongstatsError) {
      req.log.warn({ err: err.message }, "Songstats request failed");
      res.status(err.httpStatus).json({ error: err.message });
      return;
    }
    if (err instanceof Error && err.message.includes("SONGSTATS_API_KEY")) {
      req.log.error("SONGSTATS_API_KEY not configured");
      res.status(500).json({ error: "Market data service is not configured" });
      return;
    }
    req.log.error({ err }, "Unexpected error fetching Songstats data");
    res.status(500).json({ error: "Unexpected error fetching market data" });
  }
});

export default router;
