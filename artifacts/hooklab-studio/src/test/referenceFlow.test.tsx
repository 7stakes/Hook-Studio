import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import App from "@/App";

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

// Route every network call the Studio flow makes. Unrelated panels (stems,
// songstats, cyanite) are gated behind audio uploads and never fire on mount,
// so any unexpected URL returns a harmless 404.
function makeFetchMock() {
  return vi.fn(async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;

    if (url.includes("/api/reference-profile")) {
      return json({
        genre: "Synth-pop",
        artistName: "Taylor Swift",
        trackName: "Cruel Summer",
        matched: true,
        hasLyrics: true,
        hasStats: true,
        lyrics: "Reference lyrics here",
        marketSummary: "1.0B Spotify streams",
        note: "Reference locked in with lyrics and real market data.",
      });
    }

    if (url.includes("/api/lyrics")) {
      return json({
        matched: true,
        source: "musixmatch",
        track_name: "Running Back To You",
        artist_name: "Test Artist",
        album_name: null,
        language: "en",
        copyright: null,
        lyrics: "Running back to you\nRunning back to you",
        structure: [{ label: "Chorus", preview: "Running back to you", isChorus: true }],
        transcript: null,
        spotify_track_id: null,
        isrc: null,
      });
    }

    if (url.includes("/api/hook-score")) {
      const body = init?.body ? JSON.parse(init.body as string) : {};
      const hasReference = !!body.reference;
      return json({
        score: 82,
        label: "Strong Hook",
        subscores: { catchiness: 80, emotionalImpact: 75, repetition: 85, remixPotential: 78 },
        hookLine: "Running back to you",
        summary: "A confident, repeatable hook.",
        suggestions: ["Loop the chorus"],
        comparison: hasReference ? "This hook stacks up well against Cruel Summer." : "",
        reminiscentOf: hasReference ? "Reminiscent of Taylor Swift's confessional synth-pop." : "",
      });
    }

    return json({ error: "not found" }, 404);
  });
}

beforeEach(() => {
  vi.stubGlobal("fetch", makeFetchMock());
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("reference comparison flow", () => {
  it("shows comparison text with a reference and hides it once cleared", async () => {
    const user = userEvent.setup();
    render(<App />);

    // 1. Set a reference profile.
    await user.type(screen.getByTestId("input-reference-track"), "Cruel Summer");
    await user.click(screen.getByTestId("button-set-reference"));
    await screen.findByTestId("reference-summary");

    // 2. Pull lyrics so the hook can be analyzed.
    await user.type(screen.getByTestId("input-lyrics-track"), "Running Back To You");
    await user.click(screen.getByTestId("button-fetch-lyrics"));
    await screen.findByTestId("button-analyze-hook");

    // 3. Analyze with the reference set — comparison + reminiscentOf appear.
    await user.click(screen.getByTestId("button-analyze-hook"));
    expect(await screen.findByTestId("text-director-comparison")).toBeInTheDocument();
    expect(screen.getByTestId("text-reminiscent-of")).toBeInTheDocument();

    // 4. Clear the reference — this resets the prior analysis.
    await user.click(screen.getByTestId("button-clear-reference"));
    await screen.findByTestId("button-analyze-hook");

    // 5. Re-analyze without a reference — comparison text is absent.
    await user.click(screen.getByTestId("button-analyze-hook"));
    await screen.findByTestId("text-director-summary");
    expect(screen.queryByTestId("text-director-comparison")).not.toBeInTheDocument();
    expect(screen.queryByTestId("text-reminiscent-of")).not.toBeInTheDocument();
  });
});
