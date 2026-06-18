import { Router, type IRouter } from "express";
import OpenAI from "openai";
import { z } from "zod/v4";
import { ReplitConnectors } from "@replit/connectors-sdk";

const router: IRouter = Router();

// OpenAI access via the Replit AI Integrations proxy (no user API key required).
const openai = new OpenAI({
  baseURL: process.env.AI_INTEGRATIONS_OPENAI_BASE_URL,
  apiKey: process.env.AI_INTEGRATIONS_OPENAI_API_KEY,
});

// ElevenLabs via the Replit connector proxy (blueprint: elevenlabs). Never cache the client.
const connectors = new ReplitConnectors();

// A clear, confident premade ElevenLabs voice for the spoken creative direction.
const DEFAULT_VOICE_ID = "JBFqnCBsd6RMkjVDRZzb";

const referenceInput = z.object({
  genre: z.string().max(120).optional(),
  artistName: z.string().max(300).optional(),
  trackName: z.string().max(300).optional(),
  lyrics: z.string().max(20000).optional(),
  marketSummary: z.string().max(2000).optional(),
});

const hookScoreRequest = z.object({
  lyrics: z.string().min(1).max(20000),
  trackName: z.string().max(300).optional(),
  artistName: z.string().max(300).optional(),
  matched: z.boolean().optional(),
  structure: z
    .array(z.object({ label: z.string(), preview: z.string(), isChorus: z.boolean() }))
    .max(80)
    .optional(),
  reference: referenceInput.optional(),
});

const hookScoreResult = z.object({
  score: z.number().int().min(0).max(100),
  label: z.string(),
  subscores: z.object({
    catchiness: z.number().int().min(0).max(100),
    emotionalImpact: z.number().int().min(0).max(100),
    repetition: z.number().int().min(0).max(100),
    remixPotential: z.number().int().min(0).max(100),
  }),
  hookLine: z.string(),
  summary: z.string(),
  suggestions: z.array(z.string()).max(4),
  // Comparative fields — populated only when a reference profile is provided,
  // otherwise empty strings.
  comparison: z.string(),
  reminiscentOf: z.string(),
});

type HookScoreResult = z.infer<typeof hookScoreResult>;

const HOOK_SCORE_JSON_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["score", "label", "subscores", "hookLine", "summary", "suggestions", "comparison", "reminiscentOf"],
  properties: {
    score: { type: "integer", minimum: 0, maximum: 100 },
    label: { type: "string", description: "Short verdict, e.g. 'Very Strong Hook', 'Solid Hook', 'Needs Work'" },
    subscores: {
      type: "object",
      additionalProperties: false,
      required: ["catchiness", "emotionalImpact", "repetition", "remixPotential"],
      properties: {
        catchiness: { type: "integer", minimum: 0, maximum: 100 },
        emotionalImpact: { type: "integer", minimum: 0, maximum: 100 },
        repetition: { type: "integer", minimum: 0, maximum: 100 },
        remixPotential: { type: "integer", minimum: 0, maximum: 100 },
      },
    },
    hookLine: { type: "string", description: "The single catchiest line lifted verbatim from the lyrics" },
    summary: {
      type: "string",
      description:
        "2-4 sentences of spoken-style creative direction explaining the score and how to maximize the hook for a remix. Written to be read aloud.",
    },
    suggestions: {
      type: "array",
      maxItems: 4,
      items: { type: "string" },
      description: "2-3 short, concrete production/remix tips",
    },
    comparison: {
      type: "string",
      description:
        "When a reference profile is provided: 1-3 sentences on how this hook stacks up against the reference's hook (catchiness, repetition, structure), how the themes relate, and how its commercial potential reads next to the reference's real numbers. Empty string when no reference is provided.",
    },
    reminiscentOf: {
      type: "string",
      description:
        "When a reference profile is provided: a short tagline framing the comparison, e.g. \"Reminiscent of Taylor Swift's confessional pop storytelling\". Based on lyrical style, structure, genre and commercial profile only — never claim to have heard or detected the artist's voice. Empty string when no reference is provided.",
    },
  },
} as const;

// POST /api/hook-score — rate the hook from lyrics + structure using an AI model.
router.post("/hook-score", async (req, res): Promise<void> => {
  const parsed = hookScoreRequest.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid request: lyrics are required" });
    return;
  }
  const { lyrics, trackName, artistName, matched, structure, reference } = parsed.data;

  const structureText = structure?.length
    ? structure.map((s) => `${s.label}${s.isChorus ? " (chorus)" : ""}: ${s.preview}`).join("\n")
    : "Not available";

  const context = [
    trackName ? `Track: ${trackName}` : null,
    artistName ? `Artist: ${artistName}` : null,
    matched === false ? "Note: lyrics are an auto-transcription and may contain errors." : null,
  ]
    .filter(Boolean)
    .join("\n");

  const hasReference =
    !!reference && (!!reference.genre || !!reference.artistName || !!reference.trackName || !!reference.lyrics);

  const referenceText = hasReference
    ? [
        "\n\nREFERENCE PROFILE — compare the hook above against this target:",
        reference!.genre ? `Target genre: ${reference!.genre}` : null,
        reference!.artistName ? `Reference artist: ${reference!.artistName}` : null,
        reference!.trackName ? `Reference track: ${reference!.trackName}` : null,
        reference!.marketSummary ? `Reference real market performance: ${reference!.marketSummary}` : null,
        reference!.lyrics ? `Reference lyrics:\n${reference!.lyrics}` : null,
      ]
        .filter(Boolean)
        .join("\n")
    : "";

  const systemPrompt =
    "You are HookLab's AI Creative Director, an expert at evaluating the commercial and remix potential of a song's hook for DJs, producers, and remixers. " +
    "You analyze the provided lyrics and section structure and return an honest, well-calibrated hook rating. " +
    "Be specific and reference the actual lyrics. The 'summary' field is spoken aloud, so write it in a natural, encouraging-but-honest voice with no markdown or emojis. " +
    (hasReference
      ? "A REFERENCE PROFILE is provided. Evaluate the hook AS A COMPARISON against it: how this hook stacks up against the reference's hook (catchiness, repetition, structure), how the themes relate, and how its commercial potential reads next to the reference's real market numbers. " +
        "Frame the artist comparison as 'reminiscent of' / 'in the lane of' the reference artist, based ONLY on lyrical style, structure, genre and commercial profile — you are NOT given any audio or vocal recording, so never claim you detected, heard, or matched the artist's voice or timbre. " +
        "Fill 'comparison' with 1-3 sentences on how it stacks up, weave the comparative framing into the spoken 'summary', and set 'reminiscentOf' to a short tagline (e.g. \"Reminiscent of Taylor Swift's confessional pop storytelling\")."
      : "No reference profile is provided: review the hook on its own merits and return empty strings for both 'comparison' and 'reminiscentOf'.");

  try {
    const completion = await openai.chat.completions.create({
      model: "gpt-5.4",
      messages: [
        {
          role: "system",
          content: systemPrompt,
        },
        {
          role: "user",
          content:
            `${context ? context + "\n\n" : ""}Section structure:\n${structureText}\n\nLyrics:\n${lyrics}${referenceText}`,
        },
      ],
      response_format: {
        type: "json_schema",
        json_schema: { name: "hook_score", strict: true, schema: HOOK_SCORE_JSON_SCHEMA },
      },
    });

    const raw = completion.choices[0]?.message?.content;
    if (!raw) {
      req.log.error("OpenAI returned empty hook-score content");
      res.status(502).json({ error: "Hook analysis failed — empty response" });
      return;
    }

    let result: HookScoreResult;
    try {
      result = hookScoreResult.parse(JSON.parse(raw));
    } catch (e) {
      req.log.error({ err: e }, "Hook-score response failed validation");
      res.status(502).json({ error: "Hook analysis returned an unexpected response" });
      return;
    }

    req.log.info({ score: result.score, track: trackName }, "Hook score generated");
    res.json(result);
  } catch (err) {
    req.log.error({ err }, "Hook-score request failed");
    res.status(502).json({ error: "Hook analysis is temporarily unavailable" });
  }
});

const ttsRequest = z.object({ text: z.string().min(1).max(5000) });

// POST /api/tts — synthesize spoken audio for the creative-director summary.
router.post("/tts", async (req, res): Promise<void> => {
  const parsed = ttsRequest.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid request: text is required" });
    return;
  }

  let ttsRes: Response;
  try {
    ttsRes = await connectors.proxy("elevenlabs", `/v1/text-to-speech/${DEFAULT_VOICE_ID}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        text: parsed.data.text,
        model_id: "eleven_multilingual_v2",
        output_format: "mp3_44100_128",
      }),
    });
  } catch {
    req.log.warn("Could not reach ElevenLabs TTS");
    res.status(502).json({ error: "Could not reach the voice service" });
    return;
  }

  if (ttsRes.status === 401 || ttsRes.status === 403) {
    const body = (await ttsRes.json().catch(() => ({}))) as { detail?: { status?: string } };
    if (body?.detail?.status === "missing_permissions") {
      res.status(502).json({
        error:
          "The connected ElevenLabs key is missing the 'text_to_speech' permission — enable it in your ElevenLabs API key settings",
      });
      return;
    }
    res.status(502).json({ error: "ElevenLabs authentication failed — reconnect the integration" });
    return;
  }
  if (!ttsRes.ok) {
    req.log.warn({ status: ttsRes.status }, "ElevenLabs TTS failed");
    res.status(502).json({ error: "Voice synthesis failed" });
    return;
  }

  const audio = Buffer.from(await ttsRes.arrayBuffer());
  res.setHeader("Content-Type", "audio/mpeg");
  res.setHeader("Cache-Control", "no-store");
  res.send(audio);
});

export default router;
