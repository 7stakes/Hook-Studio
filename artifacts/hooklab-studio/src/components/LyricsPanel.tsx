import React, { useState } from "react";
import { Search, Loader2, AudioWaveform, Target, X, Check } from "lucide-react";
import { StepBadge } from "@/components/StepBadge";

const BASE = import.meta.env.BASE_URL?.replace(/\/$/, "") ?? "";

export interface LyricsResponse {
  matched: boolean;
  source: "musixmatch" | "transcript";
  track_name: string | null;
  artist_name: string | null;
  album_name: string | null;
  language: string | null;
  copyright: string | null;
  lyrics: string;
  structure: StructureSection[];
  transcript: string | null;
  spotify_track_id: string | null;
  isrc: string | null;
}

export interface StructureSection {
  label: string;
  preview: string;
  isChorus: boolean;
}

interface LyricsPanelProps {
  songTitle: string;
  audioFile: File | null;
  vocalStemUrl?: string | null;
  onResult?: (result: LyricsResponse | null) => void;
  /** User-designated hook text (lines joined by newlines), or null. */
  selectedHook?: string | null;
  onHookChange?: (hook: string | null) => void;
}

type Tab = "lyrics" | "structure";
type Phase = "idle" | "searching" | "transcribing" | "identifying";

export default function LyricsPanel({ songTitle, audioFile, vocalStemUrl, onResult, selectedHook, onHookChange }: LyricsPanelProps) {
  const [track, setTrack] = useState(songTitle);
  const [artist, setArtist] = useState("");
  const [data, setData] = useState<LyricsResponse | null>(null);
  const [phase, setPhase] = useState<Phase>("idle");
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>("lyrics");
  // Hook picking: indices into the rendered lyric lines that the user selected.
  const [picking, setPicking] = useState(false);
  const [hookLines, setHookLines] = useState<Set<number>>(new Set());

  const loading = phase !== "idle";

  React.useEffect(() => {
    setTrack(songTitle);
  }, [songTitle]);

  React.useEffect(() => {
    setData(null);
    setPhase("idle");
  }, [audioFile]);

  React.useEffect(() => {
    onResult?.(data);
  }, [data, onResult]);

  // A new set of lyrics invalidates any previously picked hook.
  React.useEffect(() => {
    setHookLines(new Set());
    setPicking(false);
    onHookChange?.(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data]);

  const lyricLines = React.useMemo(() => (data ? data.lyrics.split("\n") : []), [data]);

  const commitHook = (next: Set<number>) => {
    setHookLines(next);
    const text = [...next]
      .sort((a, b) => a - b)
      .map((i) => lyricLines[i])
      .filter((l) => l && l.trim())
      .join("\n")
      .trim();
    onHookChange?.(text || null);
  };

  const toggleLine = (i: number) => {
    if (!lyricLines[i]?.trim()) return;
    const next = new Set(hookLines);
    if (next.has(i)) next.delete(i);
    else next.add(i);
    commitHook(next);
  };

  const clearHook = () => {
    setHookLines(new Set());
    onHookChange?.(null);
  };

  const fetchLyrics = async () => {
    const t = track.trim();
    if (!t || loading) return;
    setPhase("searching");
    setError(null);
    try {
      const params = new URLSearchParams({ track: t });
      if (artist.trim()) params.set("artist", artist.trim());
      const res = await fetch(`${BASE}/api/lyrics?${params.toString()}`);
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(body.error || `Request failed (${res.status})`);
      }
      const json = (await res.json()) as LyricsResponse;
      setData(json);
      setTab("lyrics");
    } catch (e) {
      setData(null);
      setError(e instanceof Error ? e.message : "Failed to fetch lyrics");
    } finally {
      setPhase("idle");
    }
  };

  const identifyFromAudio = async () => {
    if ((!audioFile && !vocalStemUrl) || loading) return;
    setError(null);
    setData(null);
    setPhase("transcribing");
    try {
      const formData = new FormData();
      // Prefer the separated vocal stem — smaller payload and cleaner audio
      // gives much more accurate transcription than the full mix.
      if (vocalStemUrl) {
        formData.append("audioUrl", vocalStemUrl);
      } else if (audioFile) {
        formData.append("audio", audioFile);
      }
      // brief phase hint: server transcribes then identifies
      setTimeout(() => setPhase((p) => (p === "transcribing" ? "identifying" : p)), 1500);
      const res = await fetch(`${BASE}/api/lyrics/from-audio`, { method: "POST", body: formData });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(body.error || `Request failed (${res.status})`);
      }
      const json = (await res.json()) as LyricsResponse;
      setData(json);
      if (json.matched && json.track_name) {
        setTrack(json.track_name);
        if (json.artist_name) setArtist(json.artist_name);
      }
      setTab("lyrics");
    } catch (e) {
      setData(null);
      setError(e instanceof Error ? e.message : "Failed to identify song from audio");
    } finally {
      setPhase("idle");
    }
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter") fetchLyrics();
  };

  const loadingLabel =
    phase === "transcribing" ? "Transcribing audio…" : phase === "identifying" ? "Identifying song…" : "Searching Musixmatch…";

  return (
    <div className="col-span-3 bg-card rounded-xl border border-border p-5 flex flex-col">
      <div className="flex justify-between items-center mb-4">
        <h3 className="font-bold text-sm flex items-center gap-2">
          <StepBadge n={4} /> LYRICS &amp; STRUCTURE
        </h3>
        <span className="text-[10px] text-muted-foreground">powered by musixmatch</span>
      </div>

      {/* Search */}
      <div className="space-y-2 mb-4">
        <input
          data-testid="input-lyrics-track"
          value={track}
          onChange={(e) => setTrack(e.target.value)}
          onKeyDown={onKeyDown}
          placeholder="Track title"
          className="w-full bg-accent rounded px-3 py-1.5 text-xs outline-none focus:ring-1 focus:ring-primary placeholder:text-muted-foreground"
        />
        <div className="flex gap-2">
          <input
            data-testid="input-lyrics-artist"
            value={artist}
            onChange={(e) => setArtist(e.target.value)}
            onKeyDown={onKeyDown}
            placeholder="Artist (optional)"
            className="flex-1 min-w-0 bg-accent rounded px-3 py-1.5 text-xs outline-none focus:ring-1 focus:ring-primary placeholder:text-muted-foreground"
          />
          <button
            data-testid="button-fetch-lyrics"
            onClick={fetchLyrics}
            disabled={loading || !track.trim()}
            className="px-3 py-1.5 rounded bg-primary text-white text-xs font-medium flex items-center gap-1 hover:opacity-90 disabled:opacity-40 disabled:cursor-not-allowed"
          >
            {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
            Fetch
          </button>
        </div>
        <button
          data-testid="button-identify-audio"
          onClick={identifyFromAudio}
          disabled={loading || (!audioFile && !vocalStemUrl)}
          title={
            vocalStemUrl
              ? "Transcribe & identify from the separated vocal stem (most accurate)"
              : audioFile
                ? "Separate stems first for best accuracy, or identify from the full mix"
                : "Upload a track first"
          }
          className="w-full px-3 py-1.5 rounded border border-primary/40 bg-primary/10 text-primary text-xs font-medium flex items-center justify-center gap-1.5 hover:bg-primary/20 disabled:opacity-40 disabled:cursor-not-allowed"
        >
          {loading && (phase === "transcribing" || phase === "identifying") ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <AudioWaveform className="w-3.5 h-3.5" />
          )}
          {vocalStemUrl ? "Identify from vocal stem" : "Identify from audio"}
        </button>
      </div>

      {data && (
        <div className="flex items-center gap-4 border-b border-border mb-3">
          <button
            data-testid="tab-lyrics"
            onClick={() => setTab("lyrics")}
            className={`text-sm font-medium pb-2 ${tab === "lyrics" ? "text-primary border-b-2 border-primary" : "text-muted-foreground"}`}
          >
            Lyrics
          </button>
          <button
            data-testid="tab-structure"
            onClick={() => setTab("structure")}
            className={`text-sm font-medium pb-2 ${tab === "structure" ? "text-primary border-b-2 border-primary" : "text-muted-foreground"}`}
          >
            Structure
          </button>
          <button
            data-testid="button-pick-hook"
            onClick={() => {
              setTab("lyrics");
              setPicking((p) => !p);
            }}
            className={`ml-auto text-xs font-medium pb-2 flex items-center gap-1 ${picking ? "text-primary" : "text-muted-foreground hover:text-foreground"}`}
            title="Manually select the hook line(s) from the lyrics"
          >
            {picking ? <Check className="w-3.5 h-3.5" /> : <Target className="w-3.5 h-3.5" />}
            {picking ? "Done" : "Pick hook"}
          </button>
        </div>
      )}

      {data && selectedHook && (
        <div
          className="mb-3 flex items-start gap-2 rounded-lg border border-primary/30 bg-primary/10 px-3 py-2"
          data-testid="banner-selected-hook"
        >
          <Target className="w-3.5 h-3.5 text-primary shrink-0 mt-0.5" />
          <div className="min-w-0 flex-1">
            <p className="text-[10px] uppercase tracking-wide text-primary/80 font-semibold">Your hook</p>
            <p className="text-xs text-foreground/90 whitespace-pre-wrap leading-snug">{selectedHook}</p>
          </div>
          <button
            data-testid="button-clear-hook"
            onClick={clearHook}
            className="shrink-0 text-muted-foreground hover:text-foreground"
            title="Clear the selected hook"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      <div className="flex-1 overflow-y-auto text-sm min-h-[180px] max-h-[320px]">
        {loading && (
          <div className="flex items-center justify-center h-full text-muted-foreground text-xs gap-2">
            <Loader2 className="w-4 h-4 animate-spin" /> {loadingLabel}
          </div>
        )}

        {!loading && error && (
          <div className="flex items-center justify-center h-full text-center text-xs text-muted-foreground px-2" data-testid="text-lyrics-error">
            {error}
          </div>
        )}

        {!loading && !error && !data && (
          <div className="flex items-center justify-center h-full text-center text-xs text-muted-foreground px-2">
            Enter a track title (and artist for best results) to pull real lyrics.
          </div>
        )}

        {!loading && !error && data && (
          <>
            {data.matched ? (
              <div className="mb-3">
                <p className="text-sm font-semibold leading-tight">{data.track_name}</p>
                <p className="text-xs text-muted-foreground">{data.artist_name}</p>
              </div>
            ) : (
              <div className="mb-3" data-testid="text-transcript-notice">
                <p className="text-sm font-semibold leading-tight">Auto-transcription</p>
                <p className="text-xs text-muted-foreground">
                  Couldn&apos;t match this audio to a song — showing the raw transcript instead.
                </p>
              </div>
            )}

            {tab === "lyrics" && !picking && (
              <pre
                data-testid="text-lyrics-body"
                className="whitespace-pre-wrap font-sans text-sm leading-relaxed text-foreground/90"
              >
                {data.lyrics}
              </pre>
            )}

            {tab === "lyrics" && picking && (
              <div data-testid="lyrics-picker">
                <p className="text-[11px] text-muted-foreground mb-2">
                  Tap the line(s) that make up the hook. We&apos;ll score exactly what you pick.
                </p>
                <div className="space-y-0.5">
                  {lyricLines.map((line, i) => {
                    const blank = !line.trim();
                    if (blank) return <div key={i} className="h-2" />;
                    const active = hookLines.has(i);
                    return (
                      <button
                        key={i}
                        data-testid={`lyric-line-${i}`}
                        onClick={() => toggleLine(i)}
                        className={`block w-full text-left rounded px-2 py-1 text-sm leading-snug transition-colors ${
                          active
                            ? "bg-primary/15 text-primary ring-1 ring-primary/40"
                            : "text-foreground/90 hover:bg-accent"
                        }`}
                      >
                        {line}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {tab === "structure" && (
              <div className="space-y-2" data-testid="list-structure">
                {data.structure.length === 0 && (
                  <p className="text-xs text-muted-foreground">No structure detected.</p>
                )}
                {data.structure.map((s, i) => (
                  <div
                    key={i}
                    className={`flex gap-3 ${s.isChorus ? "bg-primary/10 text-primary p-2 rounded -mx-2" : "text-muted-foreground"}`}
                  >
                    <span className={`w-16 text-xs shrink-0 ${s.isChorus ? "font-medium" : ""}`}>{s.label}</span>
                    <span className="text-xs truncate">{s.preview}</span>
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </div>

      {data?.copyright && (
        <p className="mt-3 pt-3 border-t border-border text-[10px] text-muted-foreground leading-snug">
          {data.copyright}
        </p>
      )}
    </div>
  );
}
