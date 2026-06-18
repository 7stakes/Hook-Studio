---
name: HookLab API conventions
description: How HookLab feature endpoints are built — raw fetch + inline Zod, not OpenAPI codegen.
---
Despite the repo's contract-first scaffolding, **HookLab's feature endpoints do not use OpenAPI codegen**. `lib/api-spec/openapi.yaml` contains only `healthz`. Every real endpoint (hook-score, lyrics, songstats, cyanite, reference-profile) is hand-rolled in `artifacts/api-server/src/routes/*` with inline Zod validation, and the client (`artifacts/hooklab-studio`) calls them with raw `fetch` against `${import.meta.env.BASE_URL}api/...` — no generated React Query hooks.

**Why:** The generated client/schemas are not consumed anywhere for these endpoints; adding them to the spec would add ceremony with zero benefit and break consistency.

**How to apply:** When adding a HookLab endpoint, follow the raw-fetch + inline-Zod pattern and reuse helpers via direct exports between route files (e.g. `searchTrack`/`buildLyricsPayload` from lyrics.ts, `loadStats` from songstats.ts). Only backfill OpenAPI if contract governance is explicitly requested.
