import { Router, type IRouter } from "express";
import multer from "multer";
import { ReplitConnectors } from "@replit/connectors-sdk";
import { logger } from "../lib/logger";

const router: IRouter = Router();

const MM_BASE = "https://api.musixmatch.com/ws/1.1";

// ElevenLabs is accessed through the Replit connector proxy (blueprint: elevenlabs).
// The SDK injects auth + handles token refresh — never cache the client.
const connectors = new ReplitConnectors();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 100 * 1024 * 1024 },
});

export function getMusixmatchKey(): string {
  const k = process.env.MUSIXMATCH_API_KEY;
  if (!k) throw new Error("MUSIXMATCH_API_KEY not configured");
  return k;
}

interface StructureSection {
  label: string;
  preview: string;
  isChorus: boolean;
}

interface LyricsPayload {
  matched: boolean;
  source: "musixmatch" | "transcript";
  track_name: string | null;
  artist_name: string | null;
  album_name: string | null;
  language: string | null;
  copyright: string | null;
  lyrics: string;
  structure: StructureSection[];
  transcript: string | null;
  // Identifiers used to bridge to market-data providers (Songstats).
  spotify_track_id: string | null;
  isrc: string | null;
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

class TranscriptionError extends Error {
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

interface MusixmatchTrack {
  track_id: number;
  track_name: string;
  artist_name: string;
  album_name?: string;
  track_spotify_id?: string;
  track_isrc?: string;
}

// Find the best matching track by title/artist and/or a snippet of lyrics text.
export async function searchTrack(
  key: string,
  opts: { track?: string; artist?: string; lyrics?: string },
): Promise<MusixmatchTrack | null> {
  const url = new URL(`${MM_BASE}/track.search`);
  if (opts.track) url.searchParams.set("q_track", opts.track);
  if (opts.artist) url.searchParams.set("q_artist", opts.artist);
  if (opts.lyrics) url.searchParams.set("q_lyrics", opts.lyrics);
  url.searchParams.set("page_size", "1");
  url.searchParams.set("s_track_rating", "desc");
  url.searchParams.set("f_has_lyrics", "1");
  url.searchParams.set("apikey", key);

  const json = await fetchMusixmatch<{ track_list?: Array<{ track: MusixmatchTrack }> }>(url, "track.search");
  return json.message.body.track_list?.[0]?.track ?? null;
}

// Suggest matching tracks (artist + title) for autocomplete. Returns the
// top-rated results that have lyrics, capped at `limit`.
export async function searchTracks(
  key: string,
  opts: { track?: string; artist?: string; limit?: number },
): Promise<MusixmatchTrack[]> {
  const limit = Math.min(Math.max(opts.limit ?? 8, 1), 20);
  const url = new URL(`${MM_BASE}/track.search`);
  if (opts.track) url.searchParams.set("q_track", opts.track);
  if (opts.artist) url.searchParams.set("q_artist", opts.artist);
  url.searchParams.set("page_size", String(limit));
  url.searchParams.set("s_track_rating", "desc");
  url.searchParams.set("f_has_lyrics", "1");
  url.searchParams.set("apikey", key);

  const json = await fetchMusixmatch<{ track_list?: Array<{ track: MusixmatchTrack }> }>(url, "track.search");
  return (json.message.body.track_list ?? []).map((t) => t.track);
}

// Fetch lyrics for a track id and build the response payload, or null if unavailable.
export async function buildLyricsPayload(key: string, top: MusixmatchTrack): Promise<LyricsPayload | null> {
  const url = new URL(`${MM_BASE}/track.lyrics.get`);
  url.searchParams.set("track_id", String(top.track_id));
  url.searchParams.set("apikey", key);

  const json = await fetchMusixmatch<{
    lyrics?: { lyrics_body: string; lyrics_language?: string; lyrics_copyright?: string };
  }>(url, "track.lyrics.get");

  const lyrics = json.message.body.lyrics;
  if (!lyrics?.lyrics_body) return null;

  const cleaned = cleanLyrics(lyrics.lyrics_body);
  return {
    matched: true,
    source: "musixmatch",
    track_name: top.track_name,
    artist_name: top.artist_name,
    album_name: top.album_name ?? null,
    language: lyrics.lyrics_language ?? null,
    copyright: lyrics.lyrics_copyright ?? null,
    lyrics: cleaned,
    structure: analyzeStructure(cleaned),
    transcript: null,
    spotify_track_id: top.track_spotify_id?.trim() || null,
    isrc: top.track_isrc?.trim() || null,
  };
}

// Run an ElevenLabs Scribe (speech-to-text) request and return the transcript.
// The caller builds the FormData with either a `file` (uploaded bytes) or a
// `cloud_storage_url` (a public URL ElevenLabs fetches itself).
async function runScribe(form: FormData): Promise<string> {
  let res: Response;
  try {
    res = await connectors.proxy("elevenlabs", "/v1/speech-to-text", { method: "POST", body: form });
  } catch {
    throw new TranscriptionError("Could not reach the transcription service", 502);
  }

  if (res.status === 401 || res.status === 403) {
    const body = (await res.json().catch(() => ({}))) as { detail?: { status?: string } };
    if (body?.detail?.status === "missing_permissions") {
      throw new TranscriptionError(
        "The connected ElevenLabs key is missing the 'speech_to_text' permission — enable it in your ElevenLabs API key settings",
        502,
      );
    }
    throw new TranscriptionError("ElevenLabs authentication failed — reconnect the integration", 502);
  }
  if (res.status === 413) {
    throw new TranscriptionError(
      "The audio is too large to transcribe directly — separate the stems first and identify from the vocal track",
      413,
    );
  }
  if (!res.ok) {
    throw new TranscriptionError(`Transcription failed (status ${res.status})`, 502);
  }

  const json = (await res.json().catch(() => null)) as { text?: string } | null;
  const text = json?.text?.trim();
  if (!text) {
    throw new TranscriptionError("No speech could be transcribed from this audio", 422);
  }
  return text;
}

// Transcribe an uploaded audio buffer by uploading the bytes to ElevenLabs.
async function transcribeAudio(buffer: Buffer, filename: string, mimetype: string): Promise<string> {
  const form = new FormData();
  form.append("model_id", "scribe_v1");
  form.append("file", new Blob([new Uint8Array(buffer)], { type: mimetype || "audio/mpeg" }), filename || "audio");
  return runScribe(form);
}

// Transcribe a remote audio URL (e.g. a separated vocal stem) by handing the
// URL to ElevenLabs as cloud_storage_url. This avoids routing large audio
// through the connector proxy, which caps request body size (returns 413).
async function transcribeFromUrl(url: string): Promise<string> {
  const form = new FormData();
  form.append("model_id", "scribe_v1");
  form.append("cloud_storage_url", url);
  return runScribe(form);
}

// Build a compact, distinctive lyric query from a transcript for q_lyrics search.
function transcriptToQuery(transcript: string): string {
  // Keep it short — Musixmatch q_lyrics matches on contained words.
  return transcript.replace(/\s+/g, " ").trim().split(" ").slice(0, 12).join(" ");
}

function handleLyricsError(req: { log: typeof logger }, res: import("express").Response, err: unknown): void {
  if (err instanceof MusixmatchError) {
    req.log.warn({ err: err.message }, "Musixmatch request failed");
    res.status(err.httpStatus).json({ error: err.message });
    return;
  }
  if (err instanceof TranscriptionError) {
    req.log.warn({ err: err.message }, "Transcription request failed");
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

// GET /api/lyrics?track=...&artist=... — manual lookup by title/artist.
router.get("/lyrics", async (req, res): Promise<void> => {
  const track = typeof req.query.track === "string" ? req.query.track.trim() : "";
  const artist = typeof req.query.artist === "string" ? req.query.artist.trim() : "";

  if (!track) {
    res.status(400).json({ error: "track query parameter is required" });
    return;
  }

  try {
    const key = getMusixmatchKey();
    const top = await searchTrack(key, { track, artist });
    if (!top) {
      req.log.info({ track, artist }, "No Musixmatch match found");
      res.status(404).json({ error: "No matching track found on Musixmatch" });
      return;
    }

    const payload = await buildLyricsPayload(key, top);
    if (!payload) {
      res.status(404).json({ error: "Lyrics not available for this track" });
      return;
    }

    req.log.info({ track_id: top.track_id, track: top.track_name }, "Musixmatch lyrics fetched");
    res.json(payload);
  } catch (err) {
    handleLyricsError(req, res, err);
  }
});

// POST /api/lyrics/from-audio — transcribe audio (uploaded file or a remote
// stem URL), then identify the song.
router.post("/lyrics/from-audio", upload.single("audio"), async (req, res): Promise<void> => {
  const file = req.file;
  const audioUrl = typeof req.body?.audioUrl === "string" ? req.body.audioUrl.trim() : "";

  if (!file && !audioUrl) {
    res.status(400).json({ error: "No audio file or stem URL provided" });
    return;
  }

  try {
    const key = getMusixmatchKey();

    // Prefer the stem URL when provided: it is cleaner audio and ElevenLabs
    // fetches it directly (cloud_storage_url), avoiding the connector proxy's
    // request-body cap. Fall back to the uploaded file otherwise.
    const transcript = audioUrl
      ? await transcribeFromUrl(audioUrl)
      : await transcribeAudio(file!.buffer, file!.originalname, file!.mimetype);
    req.log.info({ chars: transcript.length, source: audioUrl ? "stem" : "upload" }, "Audio transcribed");

    const top = await searchTrack(key, { lyrics: transcriptToQuery(transcript) });
    if (top) {
      const payload = await buildLyricsPayload(key, top);
      if (payload) {
        req.log.info({ track_id: top.track_id, track: top.track_name }, "Identified song from audio");
        res.json(payload);
        return;
      }
    }

    // No confident match — return the raw transcription so the user still gets value.
    req.log.info("No Musixmatch match for transcript; returning raw transcription");
    const fallback: LyricsPayload = {
      matched: false,
      source: "transcript",
      track_name: null,
      artist_name: null,
      album_name: null,
      language: null,
      copyright: null,
      lyrics: transcript,
      structure: analyzeStructure(transcript),
      transcript,
      spotify_track_id: null,
      isrc: null,
    };
    res.json(fallback);
  } catch (err) {
    handleLyricsError(req, res, err);
  }
});

export default router;
