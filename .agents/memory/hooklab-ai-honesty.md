---
name: HookLab AI honesty boundary
description: Why artist/voice comparisons in HookLab must be framed as "reminiscent of", never claimed as detection.
---
None of the wired APIs (Cyanite, Musixmatch, Songstats, ElevenLabs, OpenAI) perform acoustic voiceprint or celebrity-voice similarity. The "reference artist" a user sets is a **user-declared target**, not something the system detects from audio.

**Rule:** Any AI review that compares the uploaded track to a reference artist must frame it as "reminiscent of / in the lane of [Artist]" based on lyrical style, structure, genre, and commercial profile only. Never claim the system heard, detected, or matched the artist's voice or timbre.

**Why:** The user explicitly wanted "sounds like Taylor Swift" framing, but we cannot truthfully detect that. The hook-score system prompt enforces this boundary; keep it intact when editing prompts.

**How to apply:** When touching the `/api/hook-score` prompt or any new comparison feature, preserve the "reminiscent of, not detected" wording and the explicit prohibition on claiming voice/timbre detection.
