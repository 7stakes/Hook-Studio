import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import request from "supertest";
import app from "../app";

// Build a Musixmatch-style envelope ({ message: { header, body } }).
function mmEnvelope(body: unknown, statusCode = 200): Response {
  return new Response(JSON.stringify({ message: { header: { status_code: statusCode }, body } }), {
    status: 200,
    headers: { "content-type": "application/json" },
  });
}

// Build a Songstats-style envelope ({ result, message, ...payload }).
function ssEnvelope(payload: Record<string, unknown>): Response {
  return new Response(JSON.stringify({ result: "success", message: "ok", ...payload }), {
    status: 200,
    headers: { "content-type": "application/json" },
  });
}

beforeAll(() => {
  // Both keys are read lazily inside the handler; set them so the lookups run.
  process.env.MUSIXMATCH_API_KEY = "test-mm-key";
  process.env.SONGSTATS_API_KEY = "test-ss-key";
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("POST /api/reference-profile", () => {
  it("resolves a matched track with lyrics and real market data", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("track.search")) {
        return mmEnvelope({
          track_list: [
            {
              track: {
                track_id: 123,
                track_name: "Cruel Summer",
                artist_name: "Taylor Swift",
                track_spotify_id: "spotify123",
                track_isrc: "USISRC0001",
              },
            },
          ],
        });
      }
      if (url.includes("track.lyrics.get")) {
        return mmEnvelope({
          lyrics: {
            lyrics_body: "I love you, it's ruining my life\nCruel summer\n*******\nNOT for Commercial use",
            lyrics_language: "en",
            lyrics_copyright: "(c) label",
          },
        });
      }
      if (url.includes("/tracks/info")) {
        return ssEnvelope({
          track_info: {
            songstats_track_id: "ss-1",
            title: "Cruel Summer",
            artists: [{ name: "Taylor Swift" }],
            release_date: "2019-08-23",
          },
        });
      }
      if (url.includes("/tracks/stats")) {
        return ssEnvelope({
          stats: [{ source: "spotify", data: { streams_total: 1_000_000_000, playlists_current: 5000 } }],
        });
      }
      if (url.includes("/tracks/historic_stats")) {
        return ssEnvelope({ stats: [{ source: "spotify", data: { history: [] } }] });
      }
      throw new Error(`Unexpected fetch in matched scenario: ${url}`);
    });

    const res = await request(app)
      .post("/api/reference-profile")
      .send({ track: "Cruel Summer", artist: "Taylor Swift", genre: "Synth-pop" });

    expect(res.status).toBe(200);
    expect(res.body.matched).toBe(true);
    expect(res.body.hasLyrics).toBe(true);
    expect(res.body.hasStats).toBe(true);
    expect(res.body.trackName).toBe("Cruel Summer");
    expect(res.body.artistName).toBe("Taylor Swift");
    expect(res.body.genre).toBe("Synth-pop");
    expect(res.body.marketSummary).toContain("Spotify streams");
    expect(res.body.note).toContain("locked in");
    // The commercial-use disclaimer must be stripped from the returned lyrics.
    expect(res.body.lyrics).not.toContain("NOT for Commercial use");
    expect(res.body.lyrics).toContain("Cruel summer");
  });

  it("falls back to a stylistic target when the track is not found", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("track.search")) {
        return mmEnvelope({ track_list: [] });
      }
      throw new Error(`Unexpected fetch in unmatched scenario: ${url}`);
    });

    const res = await request(app)
      .post("/api/reference-profile")
      .send({ track: "Some Track That Does Not Exist", artist: "Nobody" });

    expect(res.status).toBe(200);
    expect(res.body.matched).toBe(false);
    expect(res.body.hasLyrics).toBe(false);
    expect(res.body.hasStats).toBe(false);
    expect(res.body.lyrics).toBeNull();
    expect(res.body.marketSummary).toBeNull();
    // Echoes the user's input back as a stylistic target.
    expect(res.body.trackName).toBe("Some Track That Does Not Exist");
    expect(res.body.note).toContain("stylistic target");
  });

  it("accepts a genre-only target without any external lookups", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");

    const res = await request(app).post("/api/reference-profile").send({ genre: "Hyperpop" });

    expect(res.status).toBe(200);
    expect(res.body.matched).toBe(false);
    expect(res.body.genre).toBe("Hyperpop");
    expect(res.body.note).toContain("Genre target");
    // No track/artist provided, so no Musixmatch/Songstats call should happen.
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("returns 400 when no target is provided", async () => {
    const res = await request(app).post("/api/reference-profile").send({});
    expect(res.status).toBe(400);
    expect(res.body.error).toBeTruthy();
  });
});
