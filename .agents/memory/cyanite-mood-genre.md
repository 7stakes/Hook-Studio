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

**Cyanite API is MP3-only.** `/api/cyanite/analyze` rejects non-MP3 up front (mimetype/`.mp3` extension). The shared dropzone still advertises WAV/FLAC/AAC because other panels (stems, lyrics) accept those — only mood/genre is MP3-restricted.

**Tags are camelCase enums** (`rapHipHop`, `electronicDance`) — humanize for display. Tag arrays (`genreTags`/`moodTags`) carry NO confidence percentages; don't fabricate bars/percentages from them.
