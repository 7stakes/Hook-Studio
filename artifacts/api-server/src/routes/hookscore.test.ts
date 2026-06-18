import { beforeEach, describe, expect, it, vi } from "vitest";
import request from "supertest";

// Mock the OpenAI SDK so no real model call is made. `createMock` is hoisted
// so it can be referenced from inside the (also hoisted) vi.mock factory.
const { createMock } = vi.hoisted(() => ({ createMock: vi.fn() }));
vi.mock("openai", () => ({
  default: class OpenAI {
    chat = { completions: { create: createMock } };
  },
}));

// Import the app after the mock is registered.
const { default: app } = await import("../app");

const baseResponse = {
  score: 82,
  label: "Strong Hook",
  subscores: { catchiness: 80, emotionalImpact: 75, repetition: 85, remixPotential: 78 },
  hookLine: "Running back to you",
  summary: "A confident, repeatable hook with strong remix potential.",
  suggestions: ["Loop the chorus", "Add a vocal chop"],
  comparison: "",
  reminiscentOf: "",
};

function mockCompletion(overrides: Partial<typeof baseResponse> = {}): void {
  createMock.mockResolvedValue({
    choices: [{ message: { content: JSON.stringify({ ...baseResponse, ...overrides }) } }],
  });
}

beforeEach(() => {
  createMock.mockReset();
});

describe("POST /api/hook-score", () => {
  it("returns a comparison and reminiscentOf when a reference is provided", async () => {
    mockCompletion({
      comparison: "This hook stacks up well against Cruel Summer's chorus.",
      reminiscentOf: "Reminiscent of Taylor Swift's confessional synth-pop.",
    });

    const res = await request(app)
      .post("/api/hook-score")
      .send({
        lyrics: "Running back to you\nRunning back to you",
        trackName: "Running Back To You",
        reference: {
          genre: "Synth-pop",
          artistName: "Taylor Swift",
          trackName: "Cruel Summer",
          lyrics: "Cruel summer lyrics here",
          marketSummary: "1.0B Spotify streams",
        },
      });

    expect(res.status).toBe(200);
    expect(res.body.comparison).toBeTruthy();
    expect(res.body.reminiscentOf).toContain("Reminiscent");

    // The reference profile must be passed to the model in the user prompt.
    const callArg = createMock.mock.calls[0][0] as {
      messages: Array<{ role: string; content: string }>;
    };
    const systemPrompt = callArg.messages[0].content;
    const userPrompt = callArg.messages[1].content;
    expect(userPrompt).toContain("REFERENCE PROFILE");
    expect(userPrompt).toContain("Taylor Swift");
    expect(systemPrompt.toLowerCase()).toContain("reminiscent of");
  });

  it("keeps the honesty boundary: never claims to have detected the artist's voice", async () => {
    mockCompletion({ comparison: "Comparison text", reminiscentOf: "Reminiscent of X" });

    await request(app)
      .post("/api/hook-score")
      .send({
        lyrics: "Some lyrics",
        reference: { artistName: "Some Artist" },
      });

    const systemPrompt = (createMock.mock.calls[0][0] as { messages: Array<{ content: string }> })
      .messages[0].content;
    // The prompt must instruct the model never to claim acoustic voice matching.
    expect(systemPrompt).toMatch(/never claim you detected, heard, or matched the artist's voice/i);
  });

  it("returns empty comparison and reminiscentOf when no reference is provided", async () => {
    mockCompletion();

    const res = await request(app)
      .post("/api/hook-score")
      .send({ lyrics: "Running back to you\nRunning back to you", trackName: "Running Back To You" });

    expect(res.status).toBe(200);
    expect(res.body.comparison).toBe("");
    expect(res.body.reminiscentOf).toBe("");

    const callArg = createMock.mock.calls[0][0] as {
      messages: Array<{ role: string; content: string }>;
    };
    const systemPrompt = callArg.messages[0].content;
    const userPrompt = callArg.messages[1].content;
    expect(userPrompt).not.toContain("REFERENCE PROFILE");
    expect(systemPrompt).toContain("return empty strings");
  });

  it("returns 400 when lyrics are missing", async () => {
    const res = await request(app).post("/api/hook-score").send({ trackName: "No Lyrics" });
    expect(res.status).toBe(400);
    expect(createMock).not.toHaveBeenCalled();
  });

  it("returns 502 when the model returns empty content", async () => {
    createMock.mockResolvedValue({ choices: [{ message: { content: "" } }] });

    const res = await request(app).post("/api/hook-score").send({ lyrics: "Some lyrics here" });
    expect(res.status).toBe(502);
  });
});
