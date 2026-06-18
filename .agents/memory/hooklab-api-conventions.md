---
name: HookLab API conventions
description: How HookLab feature endpoints are built — contract-first OpenAPI codegen vs. legacy raw fetch.
---
HookLab is a **contract-first** repo. New feature endpoints must be defined in `lib/api-spec/openapi.yaml` first, then code generated via `pnpm --filter @workspace/api-spec run codegen`. The server validates with the generated Zod from `@workspace/api-zod` and the client uses the generated React Query hooks + types from `@workspace/api-client-react`.

Reference example: the `reference-profile` (`resolveReferenceProfile`) and `hook-score` (`scoreHook`) endpoints. Server routes parse `req.body` with `ResolveReferenceProfileBody`/`ScoreHookBody` and parse responses with `ScoreHookResponse`; the client uses `useResolveReferenceProfile`/`useScoreHook`.

**Why:** Code review rejected raw-fetch + inline-Zod for these endpoints; the repo scaffolding is contract-first and that is the required convention. A skipped codegen step is a blocking review failure.

**How to apply:**
- Add path + components to `openapi.yaml`, run codegen, then wire server/client to the generated artifacts.
- Generated Zod is permissive where the spec is (all-optional bodies, no `.trim()`). If a route needs extra rules (e.g. "at least one of artist/track/genre", trimming), enforce them manually *after* `safeParse`.
- The OpenAI strict structured-output JSON schema (`HOOK_SCORE_JSON_SCHEMA`) is separate from the generated Zod — keep it; it constrains the model response, not the HTTP contract.
- Some older endpoints (lyrics, songstats, cyanite, tts) still use raw fetch / inline Zod. Leave them unless migrating is requested, but build anything new contract-first.
- **GET hooks need an explicit queryKey:** orval types `options.query` as a non-partial `UseQueryOptions` (queryKey required). When passing `{ query: { enabled } }`, also pass `queryKey: get<Op>QueryKey(params)` (exported via the barrel) or typecheck fails with TS2741.
