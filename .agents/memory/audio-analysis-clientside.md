---
name: HookLab client-side audio analysis
description: How song key / BPM / duration are detected in HookLab Studio, and why it's client-side.
---

# Client-side audio analysis (key / BPM / duration)

Song metadata in the HookLab Studio header is detected **entirely client-side** in the browser, not via a backend or external API.

- **Duration**: from the `<audio>` element `loadedmetadata` event.
- **BPM**: `web-audio-beat-detector`'s `guess(audioBuffer)`.
- **Key**: hand-rolled in `src/lib/audioAnalysis.ts` — radix-2 FFT → chromagram (bins mapped to 12 pitch classes over ~55–4186 Hz) → Pearson correlation against Krumhansl–Kessler major/minor profiles. Returns labels like "C Major" / "A Minor".

**Why:** no paid audio-analysis API was wanted; the AudioBuffer is already decoded for the waveform, so reuse it. KS key detection is good enough for a creative tool and validated against synthetic triads.

**How to apply / gotchas:**
- `detectKey` is async and yields to the event loop every ~32 frames to avoid freezing the UI during the FFT loop. Keep it async.
- `handleFile` uses a `runId` (incrementing ref) guard so a slow analysis from an earlier upload can't overwrite metadata from a newer upload. Preserve this on any refactor.
- Key detection accuracy is approximate — don't treat it as ground truth; relative/parallel-key confusions are expected.
