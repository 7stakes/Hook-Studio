---
name: Export Brief PDF
description: How HookLab's "Export Brief" one-page PDF is generated and the single-page constraint it must honor.
---

# Export Brief (one-page PDF)

"Export Brief" / "Export PDF" buttons on the Studio page generate a **client-side** 1-page PDF with jsPDF (no server round-trip). The generator lives in `src/lib/exportBrief.ts`; it reads aggregated Studio state (track meta, mood/genre, selected hook + timing, hook score, lyrics source/structure, reference comparison).

**The one-page guarantee is load-bearing and must not regress.**
**Why:** jsPDF auto-creates a new page when `y` exceeds the page; a brief that spills to page 2 defeats the purpose. Long AI summaries, many genre/mood tags, long lyric structures, and long suggestions all push content down.
**How to apply:** keep the budget pattern — reserve `footerReserve` at the bottom, compute `contentBottom`, and gate every section/body write against remaining room (skip or truncate, set `truncated` flag → footer note). Per-field char/entry caps prevent runaway wrapping. The overflow test in `src/test/exportBrief.test.ts` asserts `getNumberOfPages() === 1` for both minimal and extreme data — run it after any layout change.

**Honesty boundary applies to the PDF too:** footer disclaimer states scores/tags are market/user-declared signals and artist comparisons are stylistic ("reminiscent of"), not acoustic matches.

Songstats market data is NOT in the brief — it lives only inside `SongstatsPanel` (keyed by spotifyTrackId) and is not lifted into Studio state. Lifting it would be required to include it.
