---
name: Cyanite mood & genre flow
description: How HookLab gets real mood/genre from Cyanite, and why the upload/result path is shaped the way it is.
---

# Cyanite mood & genre integration

The UI flow uses **client-side polling against our own backend**, not the webhook, for delivering results to the browser.

**Why:**
- Cyanite analysis is async (union states NotStarted/Enqueued/Processing/Finished/Failed/NotAuthorized). Without websockets/persistence, polling is the simplest reliable push-to-UI.
- The signed webhook (`/api/webhooks/cyanite`, HMAC-SHA512 over raw body) is kept for verification/logging and future caching, but is NOT on the UI critical path. Don't assume results flow through it.

**Upload goes through our backend, not browser→S3 directly.**
- **Why:** Cyanite's presigned S3 PUT URL is not guaranteed CORS-open for browser origins. Backend proxies: `fileUploadRequest` → server-side PUT (Content-Type MUST be `audio/mpeg`, it's baked into the signature) → `libraryTrackCreate`.

**Cyanite API is MP3-only.** `/api/cyanite/analyze` passes MP3 through and transcodes any other format (WAV/FLAC/AAC…) to MP3 with ffmpeg before upload. ffmpeg must be available at runtime (dev + deployment).

**Analysis tracks are disposable and count against an account library quota.** Each `libraryTrackCreate` permanently adds a track to the Cyanite account's library; the plan caps total library size. When full, create fails with `librarySizeLimitExceededError` ("contact sales for upgrading your plan") and `libraryTracks` may list 0 (integration-created tracks aren't always listable to bulk-delete) — so you cannot always free space via the API; it can require a plan upgrade.
**How to apply:** after reading a terminal analysis result (finished/failed/notAuthorized) in `GET /api/cyanite/analysis/:id`, fire-and-forget `libraryTracksDelete({ libraryTrackIds: [id] })` to keep the library from accumulating. Map the size-limit error to a clear, scoped 503 (not a generic "upload failed"). Client polling must treat persistent `notFound` as terminal (track was cleaned up), tolerating only a few `notFound` polls for registration lag.

**Tags are camelCase enums** (`rapHipHop`, `electronicDance`) — humanize for display. Tag arrays (`genreTags`/`moodTags`) carry NO confidence percentages; don't fabricate bars/percentages from them.
