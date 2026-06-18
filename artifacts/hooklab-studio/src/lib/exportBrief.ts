import { jsPDF } from "jspdf";
import type { HookScore } from "@workspace/api-client-react";

export interface BriefData {
  songTitle: string;
  musicalKey: string | null;
  bpm: number | null;
  duration: number;
  moodGenre: { moods: string[]; genres: string[] } | null;
  selectedHook: string | null;
  hookTiming?: string;
  hookAnalysis: HookScore | null;
  lyrics: {
    matched: boolean;
    source: string;
    artistName: string | null;
    structure: { label: string; isChorus: boolean }[];
  } | null;
  reference: {
    genre?: string | null;
    artistName?: string | null;
    trackName?: string | null;
  } | null;
}

const PINK: [number, number, number] = [255, 51, 153];
const INK: [number, number, number] = [26, 26, 30];
const MUTED: [number, number, number] = [110, 113, 122];
const LINE: [number, number, number] = [225, 226, 230];

const MAX_STRUCTURE_ENTRIES = 16;
const MAX_SUMMARY_CHARS = 460;
const MAX_COMPARISON_CHARS = 420;
const MAX_SUGGESTION_CHARS = 160;

function humanize(tag: string): string {
  return tag
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/[_-]+/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase())
    .trim();
}

function normalize(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

function clamp(text: string, max: number): string {
  const t = normalize(text);
  return t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t;
}

function formatTime(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${r.toString().padStart(2, "0")}`;
}

export function generateBriefFilename(songTitle: string): string {
  const slug =
    (songTitle || "track")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60) || "track";
  return `hooklab-brief-${slug}.pdf`;
}

export function exportBriefPdf(data: BriefData): void {
  const doc = new jsPDF({ unit: "pt", format: "a4" });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const margin = 48;
  const contentW = pageW - margin * 2;
  const lineH = 14;

  // Reserve room at the bottom for the divider + up to 3 lines of disclaimer,
  // plus a "truncated" note. Nothing in the body is allowed past contentBottom,
  // which guarantees a single page.
  const footerReserve = 52;
  const contentBottom = pageH - margin - footerReserve;

  let y = margin;
  let truncated = false;

  const setColor = (c: [number, number, number]) => doc.setTextColor(c[0], c[1], c[2]);
  const roomLeft = () => contentBottom - y;

  // ── Header band ──────────────────────────────────────────────
  doc.setFillColor(PINK[0], PINK[1], PINK[2]);
  doc.rect(0, 0, pageW, 6, "F");

  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  setColor(PINK);
  doc.text("HOOKLAB STUDIO", margin, y);
  doc.setFont("helvetica", "normal");
  setColor(MUTED);
  doc.text("Track Brief", margin + 110, y);
  const dateStr = new Date().toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
  doc.text(dateStr, pageW - margin, y, { align: "right" });
  y += 22;

  // ── Title + meta ─────────────────────────────────────────────
  doc.setFont("helvetica", "bold");
  doc.setFontSize(22);
  setColor(INK);
  const titleLines = doc.splitTextToSize(data.songTitle || "Untitled Track", contentW).slice(0, 2);
  doc.text(titleLines, margin, y);
  y += titleLines.length * 24;

  const meta = [
    data.musicalKey ?? null,
    data.bpm ? `${data.bpm} BPM` : null,
    formatTime(data.duration),
  ]
    .filter(Boolean)
    .join("   •   ");
  doc.setFont("helvetica", "normal");
  doc.setFontSize(11);
  setColor(MUTED);
  doc.text(meta, margin, y);
  y += 16;

  doc.setDrawColor(LINE[0], LINE[1], LINE[2]);
  doc.setLineWidth(1);
  doc.line(margin, y, pageW - margin, y);
  y += 22;

  // ── Budget-aware section helpers ─────────────────────────────
  // Start a section only if there's room for the title plus at least one body
  // line; otherwise mark the brief as truncated and skip the section.
  const sectionTitle = (label: string): boolean => {
    if (roomLeft() < 14 + lineH) {
      truncated = true;
      return false;
    }
    doc.setFont("helvetica", "bold");
    doc.setFontSize(9);
    setColor(PINK);
    doc.text(label.toUpperCase(), margin, y);
    y += 14;
    return true;
  };

  // Render body text, capped to the lines that fit in the remaining budget.
  const bodyText = (text: string, opts?: { italic?: boolean; size?: number }) => {
    if (roomLeft() < lineH) {
      truncated = true;
      return;
    }
    doc.setFont("helvetica", opts?.italic ? "italic" : "normal");
    doc.setFontSize(opts?.size ?? 10.5);
    setColor(INK);
    let lines = doc.splitTextToSize(text, contentW);
    const maxLines = Math.floor(roomLeft() / lineH);
    if (lines.length > maxLines) {
      lines = lines.slice(0, maxLines);
      truncated = true;
    }
    doc.text(lines, margin, y);
    y += lines.length * lineH;
  };

  // ── Hook Score (headline) ────────────────────────────────────
  const h = data.hookAnalysis;
  if (h && sectionTitle("Hook Score")) {
    const scoreY = y;
    doc.setFont("helvetica", "bold");
    doc.setFontSize(34);
    setColor(PINK);
    doc.text(String(Math.round(h.score)), margin, scoreY + 10);
    const scoreW = doc.getTextWidth(String(Math.round(h.score)));
    doc.setFontSize(12);
    setColor(MUTED);
    doc.text("/100", margin + scoreW + 4, scoreY + 10);

    doc.setFont("helvetica", "bold");
    doc.setFontSize(12);
    setColor(INK);
    doc.text(h.label || "", margin + scoreW + 52, scoreY + 2);

    const subs: [string, number][] = [
      ["Catchiness", h.subscores.catchiness],
      ["Emotional", h.subscores.emotionalImpact],
      ["Repetition", h.subscores.repetition],
      ["Remix", h.subscores.remixPotential],
    ];
    doc.setFontSize(9);
    let sx = margin + scoreW + 52;
    const subY = scoreY + 14;
    subs.forEach(([k, v]) => {
      doc.setFont("helvetica", "normal");
      setColor(MUTED);
      const text = `${k} ${Math.round(v)}`;
      doc.text(text, sx, subY);
      sx += doc.getTextWidth(text) + 16;
    });
    y = scoreY + 30;

    if (h.summary) {
      bodyText(clamp(h.summary, MAX_SUMMARY_CHARS));
      y += 4;
    }
    if (h.suggestions && h.suggestions.length > 0 && roomLeft() > lineH * 2) {
      doc.setFont("helvetica", "bold");
      doc.setFontSize(9.5);
      setColor(INK);
      doc.text("Suggestions", margin, y);
      y += 13;
      doc.setFontSize(10);
      for (const s of h.suggestions) {
        if (roomLeft() < lineH) {
          truncated = true;
          break;
        }
        bodyText(`•  ${clamp(s, MAX_SUGGESTION_CHARS)}`, { size: 10 });
      }
    }
    y += 12;
  }

  // ── Selected hook ────────────────────────────────────────────
  if (data.selectedHook) {
    if (sectionTitle(data.hookTiming ? `Selected Hook  (${data.hookTiming})` : "Selected Hook")) {
      bodyText(`“${normalize(data.selectedHook.replace(/\n/g, " / "))}”`, { italic: true });
      y += 12;
    }
  }

  // ── Mood & Genre ─────────────────────────────────────────────
  if (data.moodGenre && (data.moodGenre.moods.length || data.moodGenre.genres.length)) {
    if (sectionTitle("Mood & Genre")) {
      if (data.moodGenre.genres.length) {
        bodyText(`Genres:  ${data.moodGenre.genres.map(humanize).join(", ")}`);
      }
      if (data.moodGenre.moods.length) {
        bodyText(`Moods:  ${data.moodGenre.moods.map(humanize).join(", ")}`);
      }
      y += 12;
    }
  }

  // ── Lyrics / structure ───────────────────────────────────────
  if (data.lyrics) {
    if (sectionTitle("Lyrics & Structure")) {
      const srcLabel = data.lyrics.matched
        ? data.lyrics.source === "musixmatch"
          ? "Matched via Musixmatch"
          : "From transcript"
        : "From transcript";
      const who = data.lyrics.artistName ? ` — ${data.lyrics.artistName}` : "";
      bodyText(`${srcLabel}${who}`, { size: 10 });
      if (data.lyrics.structure.length) {
        const shown = data.lyrics.structure.slice(0, MAX_STRUCTURE_ENTRIES);
        if (data.lyrics.structure.length > MAX_STRUCTURE_ENTRIES) truncated = true;
        const struct = shown
          .map((s) => (s.isChorus ? `[${s.label}]` : s.label))
          .join("  →  ");
        bodyText(struct, { size: 10 });
      }
      y += 12;
    }
  }

  // ── Reference comparison ─────────────────────────────────────
  if (h && (h.comparison || h.reminiscentOf)) {
    if (sectionTitle("Reference Comparison")) {
      const ref = data.reference;
      const refLabel =
        [ref?.trackName, ref?.artistName].filter(Boolean).join(" — ") || ref?.genre;
      if (refLabel) bodyText(`Reference:  ${refLabel}`, { size: 10 });
      if (h.comparison) bodyText(clamp(h.comparison, MAX_COMPARISON_CHARS));
      if (h.reminiscentOf) {
        bodyText(`Reminiscent of: ${normalize(h.reminiscentOf)}`, { italic: true, size: 10 });
      }
      y += 12;
    }
  }

  // ── Footer (pinned to bottom) ────────────────────────────────
  const footerTop = pageH - margin + 8;
  doc.setDrawColor(LINE[0], LINE[1], LINE[2]);
  doc.line(margin, footerTop - 14, pageW - margin, footerTop - 14);

  if (truncated) {
    doc.setFont("helvetica", "italic");
    doc.setFontSize(7.5);
    setColor(MUTED);
    doc.text("Some details were trimmed to keep this brief to one page.", margin, footerTop - 22);
  }

  doc.setFont("helvetica", "italic");
  doc.setFontSize(7.5);
  setColor(MUTED);
  const disclaimer =
    "Scores and tags are creative-direction signals from market and user-declared data. Artist comparisons are stylistic references, not acoustic matches.";
  const dl = doc.splitTextToSize(disclaimer, contentW);
  doc.text(dl, margin, footerTop);

  doc.save(generateBriefFilename(data.songTitle));
}
