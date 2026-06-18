import { Router, type IRouter, type Request } from "express";
import { createHmac, timingSafeEqual, randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import { tmpdir } from "node:os";
import { writeFile, readFile, unlink } from "node:fs/promises";
import { join } from "node:path";
import multer from "multer";

const router: IRouter = Router();

const CYANITE_API = "https://api.cyanite.ai/graphql";

const upload = multer({
  storage: multer.memoryStorage(),
  // Generous limit so uncompressed WAV uploads (~10MB/min) fit before we
  // transcode them to MP3 for Cyanite.
  limits: { fileSize: 200 * 1024 * 1024 },
});

// Cyanite only accepts MP3. Transcode other audio formats (WAV/FLAC/AAC…) to a
// 320kbps MP3 with ffmpeg before uploading.
async function convertToMp3(input: Buffer, originalname: string): Promise<Buffer> {
  const ext = (originalname.match(/\.[a-z0-9]+$/i)?.[0] ?? ".audio").toLowerCase();
  const base = join(tmpdir(), `cyanite-${randomUUID()}`);
  const inPath = `${base}${ext}`;
  const outPath = `${base}.mp3`;

  try {
    await writeFile(inPath, input);
    await new Promise<void>((resolve, reject) => {
      const ff = spawn(
        "ffmpeg",
        ["-y", "-i", inPath, "-vn", "-codec:a", "libmp3lame", "-b:a", "320k", outPath],
        { stdio: ["ignore", "ignore", "pipe"] },
      );
      let stderr = "";
      ff.stderr.on("data", (d: Buffer) => {
        stderr += d.toString();
      });
      ff.on("error", reject);
      ff.on("close", (code) => {
        if (code === 0) resolve();
        else reject(new Error(`ffmpeg exited with code ${code}: ${stderr.slice(-500)}`));
      });
    });
    return await readFile(outPath);
  } finally {
    await unlink(inPath).catch(() => {});
    await unlink(outPath).catch(() => {});
  }
}

type RawBodyRequest = Request & { rawBody?: Buffer };

// ── Webhook signature verification ──────────────────────────────────────────

// Cyanite signs each webhook with HMAC-SHA512 over the *raw* request body using
// the webhook secret set when the integration was created, and sends the hex
// digest in the `Signature` header. The signature must be checked against the
// exact bytes received, not a re-serialized JSON object.
function signatureValid(secret: string, signature: string, rawBody: Buffer): boolean {
  const expected = createHmac("sha512", secret).update(rawBody).digest();
  const provided = Buffer.from(signature, "hex");
  if (provided.length !== expected.length) return false;
  return timingSafeEqual(provided, expected);
}

// Some providers send a GET to verify the endpoint is reachable. Respond 200.
router.get("/webhooks/cyanite", (_req, res): void => {
  res.json({ ok: true });
});

// POST /api/webhooks/cyanite — receives Cyanite analysis notifications.
// Cyanite requires a 200 response (within ~3s) or it retries and may eventually
// mark the webhook undeliverable, so we acknowledge immediately and keep the
// handler lightweight.
router.post("/webhooks/cyanite", (req, res): void => {
  const body = (req.body ?? {}) as Record<string, unknown>;
  const eventType =
    typeof body.type === "string"
      ? body.type
      : typeof body.event === "string"
        ? body.event
        : "unknown";

  // Test events triggered from the Cyanite web app are unsigned (no Signature
  // header), so accept them without verification.
  if (eventType === "TEST") {
    req.log.info("Cyanite test webhook received");
    res.status(200).json({ received: true });
    return;
  }

  const secret = process.env.CYANITE_WEBHOOK_SECRET;
  if (!secret) {
    // Fail closed in production so a misconfigured deploy can't silently accept
    // unverified webhooks; allow through in development for easy bootstrapping.
    if (process.env.NODE_ENV === "production") {
      req.log.error("CYANITE_WEBHOOK_SECRET not set — rejecting webhook in production");
      res.status(503).json({ error: "webhook verification not configured" });
      return;
    }
    req.log.warn("CYANITE_WEBHOOK_SECRET not set — accepting webhook without verification (dev only)");
    res.status(200).json({ received: true });
    return;
  }

  const signature = req.headers["signature"];
  const rawBody = (req as RawBodyRequest).rawBody;
  if (typeof signature !== "string" || !rawBody || !signatureValid(secret, signature, rawBody)) {
    req.log.warn("Rejected Cyanite webhook: invalid or missing signature");
    res.status(401).json({ error: "invalid signature" });
    return;
  }

  req.log.info({ event: eventType, body }, "Cyanite webhook verified");

  // Acknowledge quickly — the analysis result is fetched separately.
  res.status(200).json({ received: true });
});

// ── GraphQL client ──────────────────────────────────────────────────────────

class CyaniteError extends Error {
  constructor(
    message: string,
    readonly httpStatus: number,
  ) {
    super(message);
  }
}

function getToken(): string {
  const t = process.env.CYANITE_ACCESS_TOKEN;
  if (!t) throw new CyaniteError("Mood & genre analysis is not configured", 500);
  return t;
}

async function cyaniteGraphql<T>(query: string, variables: Record<string, unknown>): Promise<T> {
  const token = getToken();

  let res: Response;
  try {
    res = await fetch(CYANITE_API, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ query, variables }),
    });
  } catch {
    throw new CyaniteError("Could not reach Cyanite", 502);
  }

  if (res.status === 401 || res.status === 403) {
    throw new CyaniteError("Cyanite authentication failed — check the access token", 502);
  }
  if (!res.ok) {
    throw new CyaniteError(`Cyanite request failed (status ${res.status})`, 502);
  }

  let json: { data?: T; errors?: Array<{ message: string }> };
  try {
    json = (await res.json()) as typeof json;
  } catch {
    throw new CyaniteError("Cyanite returned an invalid response", 502);
  }

  if (json.errors?.length) {
    throw new CyaniteError(json.errors.map((e) => e.message).join("; "), 502);
  }
  if (!json.data) {
    throw new CyaniteError("Cyanite returned no data", 502);
  }
  return json.data;
}

// Analysis tracks are disposable: we only need Cyanite's mood/genre tags, not a
// permanent library entry. Each upload counts against the account's library
// size limit, so delete the track once its analysis has been read. Best-effort —
// failures are logged but never surfaced to the client.
async function deleteLibraryTrack(id: string, log: Request["log"]): Promise<void> {
  try {
    const data = await cyaniteGraphql<{
      libraryTracksDelete:
        | { __typename: "LibraryTracksDeleteSuccess"; libraryTrackIds: string[] }
        | { __typename: "LibraryTracksDeleteError"; code: string; message: string };
    }>(
      `mutation ($input: LibraryTracksDeleteInput!) {
        libraryTracksDelete(input: $input) {
          __typename
          ... on LibraryTracksDeleteSuccess { libraryTrackIds }
          ... on LibraryTracksDeleteError { code message }
        }
      }`,
      { input: { libraryTrackIds: [id] } },
    );
    if (data.libraryTracksDelete.__typename !== "LibraryTracksDeleteSuccess") {
      log.warn(
        { id, code: data.libraryTracksDelete.code, message: data.libraryTracksDelete.message },
        "Cyanite library track cleanup rejected",
      );
    }
  } catch (err) {
    log.warn({ err, id }, "Cyanite library track cleanup failed");
  }
}

// ── Upload + create library track ───────────────────────────────────────────

// POST /api/cyanite/analyze — upload an audio file to Cyanite and enqueue it for
// analysis. Returns the created library track id the client polls for results.
router.post("/cyanite/analyze", upload.single("audio"), async (req, res): Promise<void> => {
  const file = req.file;
  if (!file) {
    res.status(400).json({ error: "No audio file provided" });
    return;
  }

  // Cyanite's API only accepts MP3. Pass MP3 straight through; transcode any
  // other audio format (WAV/FLAC/AAC…) to MP3 first.
  const isMp3 =
    file.mimetype === "audio/mpeg" ||
    file.mimetype === "audio/mp3" ||
    /\.mp3$/i.test(file.originalname);

  let mp3Buffer: Buffer;
  if (isMp3) {
    mp3Buffer = file.buffer;
  } else {
    try {
      mp3Buffer = await convertToMp3(file.buffer, file.originalname);
      req.log.info(
        { from: file.mimetype || file.originalname, fromBytes: file.size, toBytes: mp3Buffer.length },
        "Transcoded audio to MP3 for Cyanite",
      );
    } catch (err) {
      req.log.error({ err }, "Failed to convert audio to MP3 for Cyanite");
      res.status(400).json({ error: "Could not convert this audio file to MP3 for analysis" });
      return;
    }
  }

  try {
    // 1. Request a pre-signed upload URL.
    const uploadReq = await cyaniteGraphql<{ fileUploadRequest: { id: string; uploadUrl: string } }>(
      `mutation { fileUploadRequest { id uploadUrl } }`,
      {},
    );
    const { id: uploadId, uploadUrl } = uploadReq.fileUploadRequest;

    // 2. PUT the file bytes to S3. The presigned URL is signed for audio/mpeg.
    const put = await fetch(uploadUrl, {
      method: "PUT",
      headers: { "Content-Type": "audio/mpeg" },
      body: mp3Buffer,
    });
    if (!put.ok) {
      req.log.error({ status: put.status }, "Cyanite file upload (PUT) failed");
      throw new CyaniteError("Uploading the track to Cyanite failed", 502);
    }

    // 3. Create the library track, which auto-enqueues analysis.
    const created = await cyaniteGraphql<{
      libraryTrackCreate:
        | { __typename: "LibraryTrackCreateSuccess"; createdLibraryTrack: { id: string } }
        | { __typename: "LibraryTrackCreateError"; code: string; message: string };
    }>(
      `mutation ($input: LibraryTrackCreateInput!) {
        libraryTrackCreate(input: $input) {
          __typename
          ... on LibraryTrackCreateSuccess { createdLibraryTrack { id } }
          ... on LibraryTrackCreateError { code message }
        }
      }`,
      { input: { uploadId } },
    );

    if (created.libraryTrackCreate.__typename !== "LibraryTrackCreateSuccess") {
      const err = created.libraryTrackCreate;
      req.log.error({ code: err.code, message: err.message }, "Cyanite libraryTrackCreate failed");
      // The Cyanite account has reached its plan's library size limit, so no new
      // tracks can be analyzed until space is freed or the plan is upgraded.
      // Surface this as a clear, scoped 503 rather than a generic upload error.
      if (err.code === "librarySizeLimitExceededError") {
        throw new CyaniteError(
          "Mood & genre analysis is temporarily unavailable — the Cyanite account has reached its plan limit.",
          503,
        );
      }
      throw new CyaniteError(err.message || "Cyanite could not create the track", 502);
    }

    const libraryTrackId = created.libraryTrackCreate.createdLibraryTrack.id;
    req.log.info({ libraryTrackId }, "Cyanite library track created");
    res.json({ libraryTrackId });
  } catch (err) {
    if (err instanceof CyaniteError) {
      res.status(err.httpStatus).json({ error: err.message });
      return;
    }
    req.log.error({ err }, "Unexpected error creating Cyanite analysis");
    res.status(500).json({ error: "Unexpected error starting mood & genre analysis" });
  }
});

// ── Poll analysis status / results ──────────────────────────────────────────

type AnalysisStatus =
  | "notStarted"
  | "enqueued"
  | "processing"
  | "finished"
  | "failed"
  | "notAuthorized"
  | "notFound";

interface AnalysisV7Finished {
  __typename: "AudioAnalysisV7Finished";
  result: { genreTags: string[]; moodTags: string[] };
}
interface AnalysisV7Failed {
  __typename: "AudioAnalysisV7Failed";
  error?: { message?: string };
}
interface AnalysisV7NotAuthorized {
  __typename: "AudioAnalysisV7NotAuthorized";
  message?: string;
}
interface AnalysisV7Other {
  __typename:
    | "AudioAnalysisV7NotStarted"
    | "AudioAnalysisV7Enqueued"
    | "AudioAnalysisV7Processing";
}
type AnalysisV7 = AnalysisV7Finished | AnalysisV7Failed | AnalysisV7NotAuthorized | AnalysisV7Other;

const STATUS_BY_TYPENAME: Record<string, AnalysisStatus> = {
  AudioAnalysisV7NotStarted: "notStarted",
  AudioAnalysisV7Enqueued: "enqueued",
  AudioAnalysisV7Processing: "processing",
  AudioAnalysisV7Finished: "finished",
  AudioAnalysisV7Failed: "failed",
  AudioAnalysisV7NotAuthorized: "notAuthorized",
};

// GET /api/cyanite/analysis/:id — current analysis status, with mood & genre
// tags once finished.
router.get("/cyanite/analysis/:id", async (req, res): Promise<void> => {
  const id = req.params.id;
  if (!id) {
    res.status(400).json({ error: "library track id is required" });
    return;
  }

  try {
    const data = await cyaniteGraphql<{
      libraryTrack: { __typename: string; audioAnalysisV7?: AnalysisV7 } | null;
    }>(
      `query ($id: ID!) {
        libraryTrack(id: $id) {
          __typename
          ... on LibraryTrack {
            audioAnalysisV7 {
              __typename
              ... on AudioAnalysisV7Finished {
                result { genreTags moodTags }
              }
              ... on AudioAnalysisV7Failed { error { message } }
              ... on AudioAnalysisV7NotAuthorized { message }
            }
          }
        }
      }`,
      { id },
    );

    const track = data.libraryTrack;
    if (!track || !track.audioAnalysisV7) {
      res.json({ status: "notFound" as AnalysisStatus });
      return;
    }

    const analysis = track.audioAnalysisV7;
    const status = STATUS_BY_TYPENAME[analysis.__typename] ?? "notFound";

    if (analysis.__typename === "AudioAnalysisV7Finished") {
      // Terminal state — we have the tags, so drop the track from Cyanite's
      // library to keep it from filling up. Fire-and-forget.
      void deleteLibraryTrack(id, req.log);
      res.json({
        status,
        genres: analysis.result.genreTags ?? [],
        moods: analysis.result.moodTags ?? [],
      });
      return;
    }
    if (analysis.__typename === "AudioAnalysisV7Failed") {
      void deleteLibraryTrack(id, req.log);
      res.json({ status, error: analysis.error?.message ?? "Analysis failed" });
      return;
    }
    if (analysis.__typename === "AudioAnalysisV7NotAuthorized") {
      void deleteLibraryTrack(id, req.log);
      res.json({ status, error: analysis.message ?? "Not authorized for this analysis" });
      return;
    }

    res.json({ status });
  } catch (err) {
    if (err instanceof CyaniteError) {
      res.status(err.httpStatus).json({ error: err.message });
      return;
    }
    req.log.error({ err }, "Unexpected error fetching Cyanite analysis");
    res.status(500).json({ error: "Unexpected error fetching mood & genre" });
  }
});

export default router;
