import { describe, it, expect, vi, beforeEach } from "vitest";
import { jsPDF } from "jspdf";
import { exportBriefPdf, generateBriefFilename, type BriefData } from "@/lib/exportBrief";

// Capture every doc instance so we can assert the rendered page count after
// the export runs (exportBriefPdf calls doc.save() internally, which jsdom
// cannot actually download — so we stub save and inspect the doc instead).
let lastDoc: jsPDF | null = null;
const saveSpy = vi.fn();

vi.mock("jspdf", async (importOriginal) => {
  const actual = await importOriginal<typeof import("jspdf")>();
  class TrackedPDF extends actual.jsPDF {
    constructor(...args: ConstructorParameters<typeof actual.jsPDF>) {
      super(...args);
      lastDoc = this as unknown as jsPDF;
      this.save = saveSpy;
    }
  }
  return { ...actual, jsPDF: TrackedPDF };
});

function pageCount(doc: jsPDF): number {
  return doc.getNumberOfPages();
}

const minimalData: BriefData = {
  songTitle: "Running Back To You",
  musicalKey: "A minor",
  bpm: 124,
  duration: 242,
  moodGenre: { moods: ["dreamy"], genres: ["house"] },
  selectedHook: "running back to you",
  hookTiming: "1:24–1:56",
  hookAnalysis: {
    score: 72,
    label: "Strong hook",
    subscores: { catchiness: 80, emotionalImpact: 70, repetition: 65, remixPotential: 78 },
    hookLine: "running back to you",
    summary: "A clear, repeatable hook with strong emotional pull.",
    suggestions: ["Tighten the pre-chorus", "Add a vocal chop layer"],
    comparison: "",
    reminiscentOf: "",
  },
  lyrics: {
    matched: true,
    source: "musixmatch",
    artistName: "Demo Artist",
    structure: [
      { label: "Intro", isChorus: false },
      { label: "Chorus", isChorus: true },
    ],
  },
  reference: null,
};

const overflowData: BriefData = {
  songTitle: "An Extremely Long Track Title That Wraps Across Multiple Lines For Testing Purposes Indeed",
  musicalKey: "F# major",
  bpm: 140,
  duration: 600,
  moodGenre: {
    moods: Array.from({ length: 30 }, (_, i) => `moodTag${i}`),
    genres: Array.from({ length: 30 }, (_, i) => `genreTag${i}`),
  },
  selectedHook: Array.from({ length: 20 }, () => "this is a very long hook line").join("\n"),
  hookTiming: "0:00–10:00",
  hookAnalysis: {
    score: 88,
    label: "Excellent",
    subscores: { catchiness: 90, emotionalImpact: 85, repetition: 88, remixPotential: 92 },
    hookLine: "x".repeat(200),
    summary: "Lorem ipsum dolor sit amet. ".repeat(60),
    suggestions: Array.from({ length: 4 }, () => "A long suggestion. ".repeat(20)),
    comparison: "Comparison text. ".repeat(60),
    reminiscentOf: "Some Artist ".repeat(20),
  },
  lyrics: {
    matched: false,
    source: "transcript",
    artistName: "Z".repeat(80),
    structure: Array.from({ length: 40 }, (_, i) => ({
      label: `Section ${i} with a long descriptive name`,
      isChorus: i % 3 === 0,
    })),
  },
  reference: { genre: "Pop", artistName: "Reference Artist", trackName: "Reference Track" },
};

describe("exportBriefPdf", () => {
  beforeEach(() => {
    lastDoc = null;
    saveSpy.mockClear();
  });

  it("produces a single-page PDF for minimal data", () => {
    exportBriefPdf(minimalData);
    expect(saveSpy).toHaveBeenCalledOnce();
    expect(lastDoc).not.toBeNull();
    expect(pageCount(lastDoc!)).toBe(1);
  });

  it("never overflows to a second page even with very long content", () => {
    exportBriefPdf(overflowData);
    expect(saveSpy).toHaveBeenCalledOnce();
    expect(pageCount(lastDoc!)).toBe(1);
  });

  it("renders without throwing when only a track is present (no analysis)", () => {
    exportBriefPdf({
      songTitle: "Bare Track",
      musicalKey: null,
      bpm: null,
      duration: 0,
      moodGenre: null,
      selectedHook: null,
      hookAnalysis: null,
      lyrics: null,
      reference: null,
    });
    expect(saveSpy).toHaveBeenCalledOnce();
    expect(pageCount(lastDoc!)).toBe(1);
  });
});

describe("generateBriefFilename", () => {
  it("slugifies the title", () => {
    expect(generateBriefFilename("Running Back To You")).toBe("hooklab-brief-running-back-to-you.pdf");
  });
  it("falls back when title is empty", () => {
    expect(generateBriefFilename("")).toBe("hooklab-brief-track.pdf");
  });
});
