import { Router, type IRouter } from "express";
import { ResolveReferenceProfileBody, SearchReferenceTracksQueryParams } from "@workspace/api-zod";
import { getMusixmatchKey, searchTrack, searchTracks, buildLyricsPayload } from "./lyrics";
import { getSongstatsKey, loadStats, TrackNotFound } from "./songstats";

const router: IRouter = Router();

// GET /api/reference-search?track=...&artist=... — lightweight autocomplete:
// suggest matching tracks (artist + title) as the user types a reference.
// Best-effort: returns an empty list when nothing matches or the lookup fails.
router.get("/reference-search", async (req, res): Promise<void> => {
  const parsed = SearchReferenceTracksQueryParams.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid search query" });
    return;
  }
  const track = parsed.data.track?.trim() || undefined;
  const artist = parsed.data.artist?.trim() || undefined;
  if (!track && !artist) {
    res.json({ results: [] });
    return;
  }

  try {
    const key = getMusixmatchKey();
    const tracks = await searchTracks(key, { track, artist, limit: 8 });
    // Dedupe by artist + title so near-identical releases don't crowd the list.
    const seen = new Set<string>();
    const results: Array<{ trackName: string; artistName: string }> = [];
    for (const t of tracks) {
      const trackName = t.track_name?.trim();
      const artistName = t.artist_name?.trim();
      if (!trackName || !artistName) continue;
      const dedupeKey = `${artistName.toLowerCase()}|${trackName.toLowerCase()}`;
      if (seen.has(dedupeKey)) continue;
      seen.add(dedupeKey);
      results.push({ trackName, artistName });
    }
    res.json({ results });
  } catch (err) {
    req.log.warn({ err }, "Reference search lookup failed");
    res.json({ results: [] });
  }
});

function formatCount(n: number): string {
  if (n >= 1_000_000_000) return `${(n / 1_000_000_000).toFixed(1)}B`;
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(Math.round(n));
}

// Turn the normalized Songstats payload into a compact, human-readable line the
// AI can reason over (and the UI can show).
function buildMarketSummary(stats: Awaited<ReturnType<typeof loadStats>>): string | null {
  const parts: string[] = [];
  if (stats.spotify?.streams_total != null) parts.push(`${formatCount(stats.spotify.streams_total)} Spotify streams`);
  if (stats.total_playlists) parts.push(`${formatCount(stats.total_playlists)} playlists`);
  if (stats.tiktok?.videos_total != null) parts.push(`${formatCount(stats.tiktok.videos_total)} TikTok videos`);
  if (stats.youtube?.views_total != null) parts.push(`${formatCount(stats.youtube.views_total)} YouTube views`);
  if (stats.shazam?.count != null) parts.push(`${formatCount(stats.shazam.count)} Shazams`);
  return parts.length ? parts.join(", ") : null;
}

// POST /api/reference-profile — resolve a reference track's lyrics + market data
// so the hook score can be framed as a comparison. Every external lookup is
// best-effort: the endpoint always succeeds and reports what it could resolve.
router.post("/reference-profile", async (req, res): Promise<void> => {
  const parsed = ResolveReferenceProfileBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Provide at least a target genre, reference artist, or reference track" });
    return;
  }
  // The generated schema marks every field optional; trim and enforce the
  // "at least one field" rule the contract documents.
  const artist = parsed.data.artist?.trim() || undefined;
  const track = parsed.data.track?.trim() || undefined;
  const genre = parsed.data.genre?.trim() || undefined;
  if (!artist && !track && !genre) {
    res.status(400).json({ error: "Provide at least a target genre, reference artist, or reference track" });
    return;
  }

  let matched = false;
  let trackName: string | null = track ?? null;
  let artistName: string | null = artist ?? null;
  let lyrics: string | null = null;
  let hasLyrics = false;
  let spotifyId: string | null = null;
  let isrc: string | null = null;

  // Resolve the reference track's lyrics + identifiers via Musixmatch.
  if (track) {
    try {
      const key = getMusixmatchKey();
      const top = await searchTrack(key, { track, artist });
      if (top) {
        matched = true;
        trackName = top.track_name;
        artistName = top.artist_name;
        const payload = await buildLyricsPayload(key, top);
        spotifyId = payload?.spotify_track_id ?? top.track_spotify_id?.trim() ?? null;
        isrc = payload?.isrc ?? top.track_isrc?.trim() ?? null;
        if (payload?.lyrics) {
          lyrics = payload.lyrics;
          hasLyrics = true;
        }
      }
    } catch (err) {
      req.log.warn({ err }, "Reference lyrics lookup failed");
    }
  }

  // Resolve the reference track's real market numbers via Songstats.
  let marketSummary: string | null = null;
  let hasStats = false;
  if (spotifyId || isrc) {
    try {
      const key = getSongstatsKey();
      const ids: Array<{ type: "spotify_track_id" | "isrc"; value: string }> = [];
      if (spotifyId) ids.push({ type: "spotify_track_id", value: spotifyId });
      if (isrc) ids.push({ type: "isrc", value: isrc });

      let stats: Awaited<ReturnType<typeof loadStats>> | null = null;
      for (let i = 0; i < ids.length; i++) {
        try {
          stats = await loadStats(req, key, ids[i]);
          break;
        } catch (e) {
          if (e instanceof TrackNotFound) {
            if (i < ids.length - 1) continue;
            break;
          }
          throw e;
        }
      }
      if (stats) {
        marketSummary = buildMarketSummary(stats);
        hasStats = !!marketSummary;
      }
    } catch (err) {
      req.log.warn({ err }, "Reference market-data lookup failed");
    }
  }

  const note = matched
    ? hasStats
      ? "Reference locked in with lyrics and real market data."
      : hasLyrics
        ? "Reference locked in with lyrics. Market data wasn't available for this track."
        : "Reference track found."
    : track
      ? "Couldn't find that exact track — using it as a stylistic target for the comparison."
      : "Genre target set for the comparison.";

  req.log.info({ track: trackName, artist: artistName, matched, hasLyrics, hasStats }, "Reference profile resolved");
  res.json({
    genre: genre ?? null,
    artistName,
    trackName,
    matched,
    hasLyrics,
    hasStats,
    lyrics,
    marketSummary,
    note,
  });
});

export default router;
