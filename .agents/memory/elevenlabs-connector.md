---
name: ElevenLabs connector usage
description: How HookLab reaches ElevenLabs (connector proxy, not raw key) and the API-key permission gotcha.
---

# ElevenLabs via Replit connector

ElevenLabs is wired through the Replit **connector** (blueprint `elevenlabs`), not a raw API key.
There is intentionally no `ELEVENLABS_*` secret.

- Install `@replit/connectors-sdk` into the *artifact package* that calls it (e.g. `artifacts/api-server`), not the workspace root (`pnpm add` at root fails with `ERR_PNPM_ADDING_TO_ROOT`).
- Call pattern: `new ReplitConnectors()` then `connectors.proxy("elevenlabs", "/v1/...", { method, headers, body })`. The proxy returns a raw `Response` — call `.json()` / `.arrayBuffer()` yourself. Do **not** cache the client.
- Speech-to-text: `POST /v1/speech-to-text`, multipart `FormData` with `model_id=scribe_v1` + `file` (Blob). Response includes `text` and `language_code`.
- Buffer→Blob typing: wrap with `new Blob([new Uint8Array(buf)], { type })` — passing a Node `Buffer` directly fails TS (`SharedArrayBuffer` mismatch with `BlobPart`).

**Why this matters / gotcha:** the connected key carries its own ElevenLabs **permission scopes**. A key without `speech_to_text` (or `text_to_speech`, `models_read`, etc.) returns HTTP 401 with body `{detail:{status:"missing_permissions"}}` even though the connector is "connected". Surface that case to the user as a fix-your-key-scopes message — it is not a code bug.

**How to apply:** when adding any ElevenLabs call, check for `res.status` 401/403 + `detail.status === "missing_permissions"` and tell the user which scope to enable in their ElevenLabs API key settings.
