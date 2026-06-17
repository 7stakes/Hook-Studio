---
name: Songstats market-data integration
description: How HookLab pulls real track market stats from Songstats and bridges from Musixmatch identification.
---

# Songstats integration (TREND & MARKET INSIGHTS panel)

- Base: `https://api.songstats.com/enterprise/v1`, auth via header `apikey: <key>` (secret `SONGSTATS_API_KEY`). Key stays server-side only.
- Keyed by track identifier (`spotify_track_id`, `isrc`, or `songstats_track_id`) — there is NO generic "trending genres" / "viral potential" endpoint. The old mock panel's "viral potential / trending genres" had no real backing; we replaced it with per-track stats.

**Bridge from identification:** Musixmatch `track.search`/`track.get` already return `track_spotify_id` (reliable) and `track_isrc` (often empty) on the track object. We surface both through the lyrics payload so the frontend can hand an identifier to Songstats. No Spotify API needed.

**Endpoints used:**
- `/tracks/info` — title, artists, release_date, `site_url` (use for "View Full Report" link), avatar.
- `/tracks/stats` — `stats[]`, one entry per source (spotify, apple_music, amazon, deezer, tiktok, youtube, shazam, instagram). Aggregate playlist/chart fields (`playlists_total`, `playlist_reach_total`, `charts_total`, `playlists_current`, `charts_current`) are ALWAYS present — `with_playlists=true` only adds a heavy per-playlist list we don't use, so don't bother. shazam → `shazams_total`; tiktok → `views_total`/`engagement_rate_total`; youtube → `video_views_total`.
- `/tracks/historic_stats?source=spotify` — daily `history[]` of `streams_total`; compute a real trend as the delta over the most recent ~28-day window. Treat its failure as non-fatal (omit trend).

**Behavior:** numeric fields can arrive as strings (e.g. `"5466719338.0"`) — coerce. A 404 from Songstats means "track not in DB" → return `{ found:false }` (HTTP 200) so the UI shows an honest empty state, NOT an error. Prefer spotify_track_id, fall back to isrc on not-found (they can resolve different records).

**Why:** keeps the panel real-data-only — it shows market stats only for an identified, released track, and an explicit "identify a track first" / "no data yet" state otherwise.
