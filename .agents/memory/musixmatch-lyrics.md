---
name: Musixmatch lyrics integration
description: How HookLab fetches lyrics from Musixmatch and the response/quirks to expect
---

# Musixmatch lyrics

No Replit connector/blueprint exists for Musixmatch — it needs a plain `MUSIXMATCH_API_KEY` secret (free key from developer.musixmatch.com), passed as the `apikey` query param. Key is used server-side only (proxy route), never sent to the client.

## Response envelope
Every endpoint wraps data as `{ message: { header: { status_code }, body: {...} } }`. The HTTP status is almost always 200 — the real status lives in `message.header.status_code` (200 ok, 401/403 auth, 429 rate-limit, 404 not found). Always branch on the inner code, not the HTTP code.

## Fetch flow used
`track.search` (q_track + optional q_artist, `f_has_lyrics=1`, page_size 1) → take top `track.track_id` → `track.lyrics.get?track_id=`. This is more robust than `matcher.lyrics.get` when the artist is unknown.

## Quirks
- **Free plan returns only a ~30% excerpt** plus a `***** NOT for Commercial use *****` disclaimer line — strip lines matching `/\*{3,}/` or `/NOT for Commercial use/i`.
- `lyrics_copyright` must be displayed (writer credits) — keep the footer.

## Structure (verse/chorus) detection
Musixmatch gives NO structure/timestamps on the free plan. We derive it: split lyrics into stanzas (blank-line separated), count normalized **lines** across the whole song, the most-repeated substantial line is the "hook"; any stanza containing it = Chorus, others = Verse N. Whole-stanza matching fails because choruses carry ad-lib variations — match on the recurring line instead.
