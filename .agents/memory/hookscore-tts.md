---
name: Hook score & TTS pipeline
description: Non-obvious constraints for the AI hook-score (OpenAI) and spoken-summary (ElevenLabs) features in HookLab Studio
---

# Hook score (OpenAI) & spoken summary (TTS)

The Studio analysis flow is a single AI call (`POST /api/hook-score`) whose
`summary` is reused as the text for `POST /api/tts`. Both panels share one
`hookAnalysis` state lifted to `Studio.tsx`; lyrics are lifted out of
`LyricsPanel` via an `onResult` callback.

## OpenAI via Replit AI Integrations proxy
- Auth is the Replit proxy, not a user key: env `AI_INTEGRATIONS_OPENAI_BASE_URL`
  + `AI_INTEGRATIONS_OPENAI_API_KEY` (provisioning needs phone verification).
- Structured output uses `response_format: json_schema` with `strict: true`.
  **Why:** strict mode requires every property listed in `required` AND
  `additionalProperties: false` on every object, or the API rejects the schema.

## ElevenLabs TTS
- Uses the ElevenLabs **connector** (not a raw key). The connector key must have
  the `text_to_speech` permission scope enabled by the user; without it the
  proxy returns 401 with `detail.status === "missing_permissions"` — surface a
  clear "enable permission" message rather than a generic error.
- See `elevenlabs-connector.md` for connector usage gotchas (raw Response, never
  cache the client).

## Frontend audio
- TTS returns `audio/mpeg`; play via `URL.createObjectURL(blob)` + `new Audio`.
  Always revoke the object URL on cleanup/source-change to avoid leaks.
