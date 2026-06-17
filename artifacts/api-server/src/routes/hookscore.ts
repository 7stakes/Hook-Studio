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

const hookScoreRequest = z.object({
  lyrics: z.string().min(1).max(20000),
  trackName: z.string().max(300).optional(),
  artistName: z.string().max(300).optional(),
  matched: z.boolean().optional(),
  structure: z
    .array(z.object({ label: z.string(), preview: z.string(), isChorus: z.boolean() }))
    .max(80)
    .optional(),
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
});

type HookScoreResult = z.infer<typeof hookScoreResult>;

const HOOK_SCORE_JSON_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["score", "label", "subscores", "hookLine", "summary", "suggestions"],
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
  },
} as const;

// POST /api/hook-score — rate the hook from lyrics + structure using an AI model.
router.post("/hook-score", async (req, res): Promise<void> => {
  const parsed = hookScoreRequest.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid request: lyrics are required" });
    return;
  }
  const { lyrics, trackName, artistName, matched, structure } = parsed.data;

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

  try {
    const completion = await openai.chat.completions.create({
      model: "gpt-5.4",
      messages: [
        {
          role: "system",
          content:
            "You are HookLab's AI Creative Director, an expert at evaluating the commercial and remix potential of a song's hook for DJs, producers, and remixers. " +
            "You analyze the provided lyrics and section structure and return an honest, well-calibrated hook rating. " +
            "Be specific and reference the actual lyrics. The 'summary' field is spoken aloud, so write it in a natural, encouraging-but-honest voice with no markdown or emojis.",
        },
        {
          role: "user",
          content:
            `${context ? context + "\n\n" : ""}Section structure:\n${structureText}\n\nLyrics:\n${lyrics}`,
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
