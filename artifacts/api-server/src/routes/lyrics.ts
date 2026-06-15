import { Router, type IRouter } from "express";
import { logger } from "../lib/logger";

const router: IRouter = Router();

const MM_BASE = "https://api.musixmatch.com/ws/1.1";

function getKey(): string {
  const k = process.env.MUSIXMATCH_API_KEY;
  if (!k) throw new Error("MUSIXMATCH_API_KEY not configured");
  return k;
}

interface StructureSection {
  label: string;
  preview: string;
  isChorus: boolean;
}

// Strip Musixmatch's commercial-use disclaimer and empty noise.
function cleanLyrics(raw: string): string {
  return raw
    .split("\n")
    .filter((l) => !/\*{3,}/.test(l) && !/NOT for Commercial use/i.test(l))
    .join("\n")
    .trim();
}

// Heuristic structure detection: the most-repeated "hook" line marks the chorus.
// Stanzas may carry slight ad-lib variations, so we match on a recurring line
// rather than on an exact whole-stanza match.
function analyzeStructure(lyrics: string): StructureSection[] {
  const stanzas = lyrics
    .split(/\n\s*\n/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);

  if (!stanzas.length) return [];

  const normLine = (s: string) => s.toLowerCase().replace(/[^a-z0-9 ]/g, "").replace(/\s+/g, " ").trim();

  // Count how often each substantial line recurs across the whole song.
  const lineCounts = new Map<string, number>();
  for (const st of stanzas) {
    for (const raw of st.split("\n")) {
      const line = normLine(raw);
      if (line.length >= 6) lineCounts.set(line, (lineCounts.get(line) ?? 0) + 1);
    }
  }

  let hook: string | null = null;
  let maxCount = 1;
  for (const [line, count] of lineCounts) {
    if (count > maxCount) {
      maxCount = count;
      hook = line;
    }
  }

  const isChorusStanza = (st: string): boolean => {
    if (!hook) return false;
    return st.split("\n").some((raw) => normLine(raw) === hook);
  };

  let verseNum = 0;
  let chorusNum = 0;
  return stanzas.map((st): StructureSection => {
    const preview = (st.split("\n")[0] || "").slice(0, 48);
    if (isChorusStanza(st)) {
      chorusNum += 1;
      return { label: chorusNum === 1 ? "Chorus" : `Chorus ${chorusNum}`, preview, isChorus: true };
    }
    verseNum += 1;
    return { label: `Verse ${verseNum}`, preview, isChorus: false };
  });
}

interface MusixmatchEnvelope<T> {
  message: { header: { status_code: number }; body: T };
}

class MusixmatchError extends Error {
  constructor(message: string, readonly httpStatus: number) {
    super(message);
  }
}

// Map a Musixmatch status_code to a thrown MusixmatchError, or return on success.
function assertMusixmatchOk(statusCode: number, call: string): void {
  if (statusCode === 200) return;
  if (statusCode === 401 || statusCode === 403) {
    throw new MusixmatchError("Musixmatch authentication failed — check the API key", 502);
  }
  if (statusCode === 429) {
    throw new MusixmatchError("Musixmatch rate limit reached — try again shortly", 429);
  }
  // 404 from Musixmatch on a lookup means "not found"; surface as upstream issue otherwise.
  throw new MusixmatchError(`Musixmatch ${call} failed (status ${statusCode})`, 502);
}

async function fetchMusixmatch<T>(url: URL, call: string): Promise<MusixmatchEnvelope<T>> {
  let res: Response;
  try {
    res = await fetch(url);
  } catch {
    throw new MusixmatchError("Could not reach Musixmatch", 502);
  }
  let json: MusixmatchEnvelope<T>;
  try {
    json = (await res.json()) as MusixmatchEnvelope<T>;
  } catch {
    throw new MusixmatchError("Musixmatch returned an invalid response", 502);
  }
  if (!json?.message?.header) {
    throw new MusixmatchError("Musixmatch returned an unexpected response", 502);
  }
  assertMusixmatchOk(json.message.header.status_code, call);
  return json;
}

// GET /api/lyrics?track=...&artist=...
router.get("/lyrics", async (req, res): Promise<void> => {
  const track = typeof req.query.track === "string" ? req.query.track.trim() : "";
  const artist = typeof req.query.artist === "string" ? req.query.artist.trim() : "";

  if (!track) {
    res.status(400).json({ error: "track query parameter is required" });
    return;
  }

  try {
    const key = getKey();

    // 1. Find the best matching track
    const searchUrl = new URL(`${MM_BASE}/track.search`);
    searchUrl.searchParams.set("q_track", track);
    if (artist) searchUrl.searchParams.set("q_artist", artist);
    searchUrl.searchParams.set("page_size", "1");
    searchUrl.searchParams.set("s_track_rating", "desc");
    searchUrl.searchParams.set("f_has_lyrics", "1");
    searchUrl.searchParams.set("apikey", key);

    const searchJson = await fetchMusixmatch<{
      track_list?: Array<{ track: { track_id: number; track_name: string; artist_name: string; album_name?: string } }>;
    }>(searchUrl, "track.search");

    const top = searchJson.message.body.track_list?.[0]?.track;
    if (!top) {
      req.log.info({ track, artist }, "No Musixmatch match found");
      res.status(404).json({ error: "No matching track found on Musixmatch" });
      return;
    }

    // 2. Fetch lyrics for the matched track
    const lyricsUrl = new URL(`${MM_BASE}/track.lyrics.get`);
    lyricsUrl.searchParams.set("track_id", String(top.track_id));
    lyricsUrl.searchParams.set("apikey", key);

    const lyricsJson = await fetchMusixmatch<{
      lyrics?: { lyrics_body: string; lyrics_language?: string; lyrics_copyright?: string };
    }>(lyricsUrl, "track.lyrics.get");

    const lyrics = lyricsJson.message.body.lyrics;
    if (!lyrics?.lyrics_body) {
      res.status(404).json({ error: "Lyrics not available for this track" });
      return;
    }

    const cleaned = cleanLyrics(lyrics.lyrics_body);

    req.log.info({ track_id: top.track_id, track: top.track_name }, "Musixmatch lyrics fetched");

    res.json({
      track_name: top.track_name,
      artist_name: top.artist_name,
      album_name: top.album_name ?? null,
      language: lyrics.lyrics_language ?? null,
      copyright: lyrics.lyrics_copyright ?? null,
      lyrics: cleaned,
      structure: analyzeStructure(cleaned),
    });
  } catch (err) {
    if (err instanceof MusixmatchError) {
      req.log.warn({ err: err.message }, "Musixmatch request failed");
      res.status(err.httpStatus).json({ error: err.message });
      return;
    }
    if (err instanceof Error && err.message.includes("MUSIXMATCH_API_KEY")) {
      req.log.error("MUSIXMATCH_API_KEY not configured");
      res.status(500).json({ error: "Lyrics service is not configured" });
      return;
    }
    req.log.error({ err }, "Unexpected error fetching lyrics");
    res.status(500).json({ error: "Unexpected error fetching lyrics" });
  }
});

export default router;
