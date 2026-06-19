import React, { useState, useRef, useEffect, useCallback, useMemo } from "react";
import { Sidebar } from "@/components/Sidebar";
import StemsPanel from "@/components/StemsPanel";
import LyricsPanel, { type LyricsResponse } from "@/components/LyricsPanel";
import HookScorePanel, { type HookScoreResult } from "@/components/HookScorePanel";
import ReferenceProfilePanel, { type ReferenceProfile } from "@/components/ReferenceProfilePanel";
import CreativeDirectorPanel from "@/components/CreativeDirectorPanel";
import SongstatsPanel from "@/components/SongstatsPanel";
import MoodGenrePanel, { type MoodGenreResult } from "@/components/MoodGenrePanel";
import { TopNav } from "@/components/TopNav";
import { useTrackInfo } from "@/context/TrackInfoContext";
import { analyzeAudio } from "@/lib/audioAnalysis";
import { exportBriefPdf } from "@/lib/exportBrief";
import { useScoreHook } from "@workspace/api-client-react";
import { useToast } from "@/hooks/use-toast";
import { StepBadge } from "@/components/StepBadge";
import {
  MoreHorizontal, Play, Pause, Plus,
  Download, Calendar, Upload, Music
} from "lucide-react";

function seededRand(seed: number): number {
  let t = (seed + 0x6d2b79f5) | 0;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 0xffffffff;
}

function formatTime(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s.toString().padStart(2, "0")}`;
}

// Cyanite tags are camelCase enum values (e.g. "rapHipHop") — render them as
// readable labels: "Rap Hip Hop".
function humanizeLabel(tag: string): string {
  const spaced = tag
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[_-]+/g, " ")
    .trim();
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

const NUM_BARS = 150;
const DEMO_CHORUS_START = 51;
const DEMO_CHORUS_END = 72;

export default function Studio() {
  const [audioFile, setAudioFile] = useState<File | null>(null);
  const [songTitle, setSongTitle] = useState("Musicathon 2026 Rocks!!!");
  const [duration, setDuration] = useState(242);
  const [bpm, setBpm] = useState<number | null>(null);
  const [musicalKey, setMusicalKey] = useState<string | null>(null);
  const [currentTime, setCurrentTime] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [realWaveform, setRealWaveform] = useState<number[] | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  // Bumped each time a new audio file is loaded. Used as a React `key` to
  // remount panels that hold uncontrolled internal state (stems, reference
  // inputs) so replacing the audio fully resets every panel.
  const [resetKey, setResetKey] = useState(0);

  const [lyricsResult, setLyricsResult] = useState<LyricsResponse | null>(null);
  const [vocalStemUrl, setVocalStemUrl] = useState<string | null>(null);
  const [hookAnalysis, setHookAnalysis] = useState<HookScoreResult | null>(null);
  const [hookLoading, setHookLoading] = useState(false);
  const [hookError, setHookError] = useState<string | null>(null);
  const [moodGenre, setMoodGenre] = useState<MoodGenreResult | null>(null);
  const [referenceProfile, setReferenceProfile] = useState<ReferenceProfile | null>(null);
  // User-designated hook: text picked from the lyrics, and an optional region
  // marked on the waveform (fractions 0..1 of the track duration).
  const [selectedHook, setSelectedHook] = useState<string | null>(null);
  const [hookRegion, setHookRegion] = useState<{ start: number; end: number } | null>(null);
  const [draftRegion, setDraftRegion] = useState<{ start: number; end: number } | null>(null);

  // Human-readable timing of the marked hook region (placement context for the
  // analysis), e.g. "0:45–1:05".
  const hookTiming = useMemo(() => {
    if (!hookRegion) return undefined;
    const a = formatTime(hookRegion.start * duration);
    const b = formatTime(hookRegion.end * duration);
    return `${a}–${b}`;
  }, [hookRegion, duration]);

  const { setInfo } = useTrackInfo();
  const scoreMutation = useScoreHook();

  // Publish basic track info so other pages (e.g. Trends) can read it. Studio
  // stays mounted across navigation, so this keeps the shared info current.
  useEffect(() => {
    setInfo({
      hasRealAudio: !!audioFile,
      songTitle,
      musicalKey,
      bpm,
      duration,
      isProcessing,
    });
  }, [audioFile, songTitle, musicalKey, bpm, duration, isProcessing, setInfo]);

  const handleMoodGenre = useCallback((r: MoodGenreResult | null) => {
    setMoodGenre(r);
  }, []);

  const handleLyricsResult = useCallback((r: LyricsResponse | null) => {
    setLyricsResult(r);
    setHookAnalysis(null);
    setHookError(null);
  }, []);

  // Picking a different hook invalidates any prior score so the displayed
  // result always reflects the hook that was actually analyzed.
  const handleHookChange = useCallback((hook: string | null) => {
    setSelectedHook(hook);
    setHookAnalysis(null);
    setHookError(null);
  }, []);

  const handleVocalStem = useCallback((url: string | null) => {
    setVocalStemUrl(url);
  }, []);

  // Changing the reference invalidates any prior (non-comparative) analysis.
  const handleReferenceChange = useCallback((profile: ReferenceProfile | null) => {
    setReferenceProfile(profile);
    setHookAnalysis(null);
    setHookError(null);
  }, []);

  const analyzeHook = useCallback(async () => {
    if (!lyricsResult || !lyricsResult.lyrics.trim() || hookLoading) return;
    setHookLoading(true);
    setHookError(null);
    try {
      const data = await scoreMutation.mutateAsync({
        data: {
          lyrics: lyricsResult.lyrics,
          trackName: lyricsResult.track_name ?? songTitle,
          artistName: lyricsResult.artist_name ?? undefined,
          matched: lyricsResult.matched,
          structure: lyricsResult.structure,
          selectedHook: selectedHook ?? undefined,
          hookTiming,
          reference: referenceProfile
            ? {
                genre: referenceProfile.genre ?? undefined,
                artistName: referenceProfile.artistName ?? undefined,
                trackName: referenceProfile.trackName ?? undefined,
                lyrics: referenceProfile.lyrics ?? undefined,
                marketSummary: referenceProfile.marketSummary ?? undefined,
              }
            : undefined,
        },
      });
      setHookAnalysis(data);
    } catch (e) {
      setHookError(e instanceof Error ? e.message : "Could not analyze the hook");
    } finally {
      setHookLoading(false);
    }
  }, [lyricsResult, hookLoading, songTitle, referenceProfile, selectedHook, hookTiming, scoreMutation]);

  const canAnalyze = !!lyricsResult && !!lyricsResult.lyrics.trim();

  const { toast } = useToast();

  const canExport =
    !!audioFile ||
    !!hookAnalysis ||
    !!moodGenre ||
    !!lyricsResult;

  const handleExportBrief = useCallback(() => {
    if (!canExport) {
      toast({
        title: "Nothing to export yet",
        description: "Upload a track and run an analysis first.",
      });
      return;
    }
    exportBriefPdf({
      songTitle,
      musicalKey,
      bpm,
      duration,
      moodGenre,
      selectedHook,
      hookTiming,
      hookAnalysis,
      lyrics: lyricsResult
        ? {
            matched: lyricsResult.matched,
            source: lyricsResult.source,
            artistName: lyricsResult.artist_name,
            structure: lyricsResult.structure.map((s) => ({
              label: s.label,
              isChorus: s.isChorus,
            })),
          }
        : null,
      reference: referenceProfile
        ? {
            genre: referenceProfile.genre,
            artistName: referenceProfile.artistName,
            trackName: referenceProfile.trackName,
          }
        : null,
    });
  }, [
    canExport,
    toast,
    songTitle,
    musicalKey,
    bpm,
    duration,
    moodGenre,
    selectedHook,
    hookTiming,
    hookAnalysis,
    lyricsResult,
    referenceProfile,
  ]);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const animFrameRef = useRef<number>(0);
  const objectUrlRef = useRef<string | null>(null);
  const analysisRunRef = useRef(0);

  useEffect(() => {
    return () => {
      if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current);
    };
  }, []);

  const demoWaveform = useMemo(() =>
    Array.from({ length: NUM_BARS }, (_, i) => {
      const a = seededRand(i * 17 + 3);
      const b = seededRand(i * 7 + 11);
      const c = seededRand(i * 31 + 5);
      const inChorus = i >= DEMO_CHORUS_START && i <= DEMO_CHORUS_END;
      return Math.min(1, 0.15 + a * 0.45 + b * 0.25 + c * 0.15 + (inChorus ? 0.15 : 0));
    }), []);

  const activeWaveform = realWaveform ?? demoWaveform;

  const handleFile = useCallback(async (file: File) => {
    if (!file.type.startsWith("audio/")) return;

    const runId = ++analysisRunRef.current;

    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.src = "";
    }
    cancelAnimationFrame(animFrameRef.current);

    setIsProcessing(true);
    setAudioFile(file);
    setSongTitle(file.name.replace(/\.[^/.]+$/, ""));
    setCurrentTime(0);
    setIsPlaying(false);
    setRealWaveform(null);
    setBpm(null);
    setMusicalKey(null);
    // Replacing the audio starts a clean slate: clear every analysis result and
    // user selection so nothing from the previous track lingers.
    setHookAnalysis(null);
    setHookError(null);
    setHookRegion(null);
    setDraftRegion(null);
    setLyricsResult(null);
    setVocalStemUrl(null);
    setMoodGenre(null);
    setReferenceProfile(null);
    setSelectedHook(null);
    setResetKey((k) => k + 1);

    if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current);
    const objectUrl = URL.createObjectURL(file);
    objectUrlRef.current = objectUrl;
    const audio = new Audio(objectUrl);
    audioRef.current = audio;

    audio.addEventListener("loadedmetadata", () => {
      setDuration(audio.duration);
    });
    audio.addEventListener("ended", () => {
      setIsPlaying(false);
      setCurrentTime(0);
    });

    try {
      const buf = await file.arrayBuffer();
      const ctx = new AudioContext();
      const decoded = await ctx.decodeAudioData(buf);
      await ctx.close();

      const data = decoded.getChannelData(0);
      const blockSize = Math.floor(data.length / NUM_BARS);
      const bars = Array.from({ length: NUM_BARS }, (_, i) => {
        const start = i * blockSize;
        const end = start + blockSize;
        let peak = 0;
        for (let j = start; j < end; j++) {
          const abs = Math.abs(data[j]);
          if (abs > peak) peak = abs;
        }
        return peak;
      });
      if (analysisRunRef.current !== runId) return;
      const globalPeak = Math.max(...bars, 0.001);
      setRealWaveform(bars.map((v) => v / globalPeak));

      const { key, bpm: detectedBpm } = await analyzeAudio(decoded);
      if (analysisRunRef.current !== runId) return;
      setMusicalKey(key);
      setBpm(detectedBpm);
    } catch {
      // fallback: keep demo waveform
    }
    if (analysisRunRef.current === runId) setIsProcessing(false);
  }, []);

  const togglePlay = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return;
    if (isPlaying) {
      audio.pause();
      cancelAnimationFrame(animFrameRef.current);
      setIsPlaying(false);
    } else {
      audio.play();
      setIsPlaying(true);
      const tick = () => {
        setCurrentTime(audio.currentTime);
        if (!audio.paused) animFrameRef.current = requestAnimationFrame(tick);
      };
      animFrameRef.current = requestAnimationFrame(tick);
    }
  }, [isPlaying]);

  const seekTo = useCallback((pct: number) => {
    const audio = audioRef.current;
    if (!audio || !audio.duration) return;
    audio.currentTime = pct * audio.duration;
    setCurrentTime(audio.currentTime);
  }, []);

  // Waveform pointer interaction: a small drag selects a hook region, while a
  // tap (no meaningful movement) falls back to seeking.
  const dragStartRef = useRef<number | null>(null);
  const draggedRef = useRef(false);

  const fracFromPointer = (e: React.PointerEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
  };

  const handleWavePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!hasRealAudio) return;
    const f = fracFromPointer(e);
    dragStartRef.current = f;
    draggedRef.current = false;
    setDraftRegion({ start: f, end: f });
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handleWavePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!hasRealAudio || dragStartRef.current === null) return;
    const f = fracFromPointer(e);
    const start = dragStartRef.current;
    if (Math.abs(f - start) > 0.01) draggedRef.current = true;
    setDraftRegion({ start: Math.min(start, f), end: Math.max(start, f) });
  };

  const handleWavePointerUp = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!hasRealAudio) return;
    const start = dragStartRef.current;
    dragStartRef.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    const f = fracFromPointer(e);
    if (draggedRef.current && start !== null) {
      const region = { start: Math.min(start, f), end: Math.max(start, f) };
      setHookRegion(region);
      setDraftRegion(null);
      setHookAnalysis(null);
      setHookError(null);
    } else {
      // Treated as a tap → seek.
      setDraftRegion(null);
      seekTo(f);
    }
    draggedRef.current = false;
  };

  const handleWavePointerCancel = () => {
    dragStartRef.current = null;
    draggedRef.current = false;
    setDraftRegion(null);
  };

  const clearHookRegion = useCallback(() => {
    setHookRegion(null);
    setHookAnalysis(null);
    setHookError(null);
  }, []);

  useEffect(() => {
    return () => {
      cancelAnimationFrame(animFrameRef.current);
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current.src = "";
      }
    };
  }, []);

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  };
  const handleDragLeave = () => setIsDragging(false);
  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files[0];
    if (file) handleFile(file);
  };

  const svgW = 1000;
  const svgH = 80;
  const cx = svgH / 2;
  const barW = 4;
  const barGap = (svgW - NUM_BARS * barW) / (NUM_BARS - 1);
  const maxHalf = svgH / 2 - 2;

  const playheadX = (currentTime / (duration || 1)) * svgW;

  const chorusX1 = DEMO_CHORUS_START * (barW + barGap);
  const chorusX2 = (DEMO_CHORUS_END + 1) * (barW + barGap) - barGap;

  const hasRealAudio = !!audioFile;

  return (
    <div className="min-h-screen bg-background text-foreground flex">
      <Sidebar />
      <div className="flex-1 ml-[240px] flex flex-col min-h-screen relative pb-24">

        {/* Top Nav */}
        <TopNav />

        {/* Hidden file input */}
        <input
          ref={fileInputRef}
          type="file"
          accept="audio/*"
          className="hidden"
          data-testid="input-audio-upload"
          onChange={(e) => { const f = e.target.files?.[0]; if (f) handleFile(f); e.target.value = ""; }}
        />

        <main className="flex-1 p-8 overflow-y-auto">

          {/* Song Header */}
          <div className="flex items-center justify-between mb-6">
            <div className="flex items-center gap-4">
              {/* Album art / upload trigger */}
              <button
                data-testid="button-upload-art"
                onClick={() => fileInputRef.current?.click()}
                className={`w-16 h-16 rounded-md border flex items-center justify-center shrink-0 transition-colors group
                  ${hasRealAudio
                    ? "bg-gradient-to-br from-indigo-900 to-purple-900 border-border"
                    : "border-dashed border-primary/40 bg-primary/5 hover:bg-primary/10"}`}
              >
                {hasRealAudio
                  ? <Music className="w-6 h-6 text-primary/60" />
                  : <Upload className="w-5 h-5 text-primary/60 group-hover:text-primary transition-colors" />}
              </button>

              <div>
                <h1 className="text-2xl font-bold">{songTitle}</h1>
                <div className="flex items-center gap-2 text-sm text-muted-foreground mt-1">
                  {hasRealAudio
                    ? <>
                        <span className="text-foreground font-medium">{audioFile!.name.split(".").pop()?.toUpperCase()} file</span>
                        <span>•</span>
                        <span data-testid="text-key">{isProcessing ? "Detecting key…" : (musicalKey ?? "Key —")}</span>
                        <span>•</span>
                        <span data-testid="text-bpm">{isProcessing ? "Detecting BPM…" : (bpm ? `${bpm} BPM` : "BPM —")}</span>
                        <span>•</span>
                        <span data-testid="text-duration">{formatTime(duration)}</span>
                      </>
                    : <>
                        <span className="text-foreground font-medium">Upload a track</span>
                        <span>•</span>
                        <span>key, tempo &amp; length detected automatically</span>
                      </>
                  }
                </div>
              </div>
            </div>

            <div className="flex items-center gap-3">
              <button
                data-testid="button-upload-audio"
                onClick={() => fileInputRef.current?.click()}
                className="px-4 py-2 bg-primary/10 hover:bg-primary/20 border border-primary/30 text-primary rounded-md text-sm font-medium flex items-center gap-2 transition-colors"
              >
                <Upload className="w-4 h-4" />
                {hasRealAudio ? "Replace Audio" : "Upload Audio"}
              </button>
              <button className="px-4 py-2 bg-accent hover:bg-accent/80 text-white rounded-md text-sm font-medium flex items-center gap-2">
                <Plus className="w-4 h-4" /> Add to Project
              </button>
              <button
                data-testid="button-export-brief"
                onClick={handleExportBrief}
                disabled={!canExport}
                className="px-4 py-2 border border-border hover:bg-accent text-white rounded-md text-sm font-medium disabled:opacity-50 disabled:cursor-not-allowed"
              >
                Export Brief
              </button>
              <button className="p-2 border border-border hover:bg-accent rounded-md">
                <MoreHorizontal className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Drop Zone / Waveform */}
          <div
            className={`mb-8 bg-card rounded-xl border p-4 shadow-sm transition-colors ${isDragging ? "border-primary bg-primary/5" : "border-border"}`}
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
          >
            <div className="flex justify-between items-center mb-3">
              <h3 className="font-bold text-sm flex items-center gap-2">
                <StepBadge n={1} /> UPLOAD AUDIO
              </h3>
              <span className="text-[10px] text-muted-foreground">key, tempo &amp; length detected automatically</span>
            </div>

            {!hasRealAudio && (
              <div
                className="flex flex-col items-center justify-center py-4 mb-3 rounded-lg border border-dashed border-primary/25 cursor-pointer hover:border-primary/50 hover:bg-primary/5 transition-colors"
                onClick={() => fileInputRef.current?.click()}
                data-testid="dropzone-audio"
              >
                <Upload className="w-5 h-5 text-primary/50 mb-1" />
                <p className="text-xs text-muted-foreground">
                  Drop an audio file here or{" "}
                  <span className="text-primary font-medium">click to browse</span>
                  {" "}— MP3, WAV, FLAC, AAC
                </p>
              </div>
            )}

            <div className="flex items-center gap-4 h-28">
              <button
                data-testid="button-play-pause"
                onClick={togglePlay}
                disabled={!hasRealAudio}
                className="w-12 h-12 rounded-full bg-primary flex items-center justify-center text-white shrink-0 hover:scale-105 transition-transform disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:scale-100"
              >
                {isPlaying
                  ? <Pause className="w-5 h-5" />
                  : <Play className="w-5 h-5 ml-1" />}
              </button>

              <div className="flex-1 h-full relative">
                {/* Section labels */}
                <div className="absolute top-0 left-0 right-0 h-5 flex pointer-events-none">
                  {(hasRealAudio
                    ? [{ label: "Start", left: "0%" }, { label: formatTime(duration * 0.25), left: "25%" }, { label: formatTime(duration * 0.5), left: "50%" }, { label: formatTime(duration * 0.75), left: "75%" }]
                    : [
                        { label: "Intro", left: "0%", active: false },
                        { label: "Verse 1", left: "12%", active: false },
                        { label: "Pre", left: "25%", active: false },
                        { label: "Chorus", left: "34%", active: true },
                        { label: "Verse 2", left: "48%", active: false },
                        { label: "Chorus", left: "62%", active: false },
                        { label: "Bridge", left: "79%", active: false },
                        { label: "Chorus", left: "90%", active: false },
                      ]
                  ).map(({ label, left, active }: { label: string; left: string; active?: boolean }) => (
                    <span
                      key={label + left}
                      className={`absolute text-[11px] font-medium -translate-x-1/2 ${active ? "text-primary" : "text-muted-foreground"}`}
                      style={{ left }}
                    >{label}</span>
                  ))}
                </div>

                {/* Waveform SVG — tap to seek, drag to mark the hook region */}
                <svg
                  viewBox={`0 0 ${svgW} ${svgH}`}
                  preserveAspectRatio="none"
                  className={`absolute inset-0 w-full ${hasRealAudio ? "cursor-crosshair touch-none" : "cursor-pointer"}`}
                  style={{ marginTop: "20px", height: "calc(100% - 20px)" }}
                  onClick={(e) => {
                    if (hasRealAudio) return;
                    const rect = e.currentTarget.getBoundingClientRect();
                    seekTo((e.clientX - rect.left) / rect.width);
                  }}
                  onPointerDown={handleWavePointerDown}
                  onPointerMove={handleWavePointerMove}
                  onPointerUp={handleWavePointerUp}
                  onPointerCancel={handleWavePointerCancel}
                >
                  <defs>
                    <linearGradient id="barPurple" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#a855f7" stopOpacity="0.9" />
                      <stop offset="100%" stopColor="#6d28d9" stopOpacity="0.6" />
                    </linearGradient>
                    <linearGradient id="barPink" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#ff2d78" stopOpacity="1" />
                      <stop offset="100%" stopColor="#c026d3" stopOpacity="0.8" />
                    </linearGradient>
                    <linearGradient id="barPlayed" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#ff2d78" stopOpacity="0.7" />
                      <stop offset="100%" stopColor="#8b5cf6" stopOpacity="0.5" />
                    </linearGradient>
                  </defs>

                  {/* Chorus selection (demo only) */}
                  {!hasRealAudio && (
                    <rect
                      x={chorusX1 - 2} y={1}
                      width={chorusX2 - chorusX1 + 4} height={svgH - 2}
                      rx={4} ry={4}
                      fill="rgba(255,45,120,0.08)"
                      stroke="#ff2d78" strokeWidth="1.5"
                    />
                  )}

                  {/* User-marked hook region (committed or in-progress) */}
                  {hasRealAudio && (hookRegion || draftRegion) && (() => {
                    const r = draftRegion ?? hookRegion!;
                    const x = r.start * svgW;
                    const w = Math.max(1, (r.end - r.start) * svgW);
                    return (
                      <rect
                        data-testid="hook-region"
                        x={x} y={1}
                        width={w} height={svgH - 2}
                        rx={4} ry={4}
                        fill="rgba(255,45,120,0.12)"
                        stroke="#ff2d78"
                        strokeWidth="1.5"
                        strokeDasharray={draftRegion ? "4 3" : undefined}
                      />
                    );
                  })()}

                  {/* Bars */}
                  {activeWaveform.map((h, i) => {
                    const x = i * (barW + barGap);
                    const halfH = h * maxHalf;
                    const isPlayed = x < playheadX;
                    const inDemoChorus = !hasRealAudio && i >= DEMO_CHORUS_START && i <= DEMO_CHORUS_END;
                    let fill: string;
                    if (hasRealAudio) {
                      fill = isPlayed ? "url(#barPlayed)" : "url(#barPurple)";
                    } else {
                      fill = inDemoChorus ? "url(#barPink)" : "url(#barPurple)";
                    }
                    return (
                      <rect
                        key={i}
                        x={x} y={cx - halfH}
                        width={barW} height={halfH * 2}
                        rx={1} ry={1}
                        fill={fill}
                        opacity={hasRealAudio ? (isPlayed ? 1 : 0.55) : (inDemoChorus ? 1 : 0.75)}
                      />
                    );
                  })}

                  {/* Playhead */}
                  {hasRealAudio && currentTime > 0 && (
                    <line
                      x1={playheadX} y1={0}
                      x2={playheadX} y2={svgH}
                      stroke="#ff2d78" strokeWidth="1.5"
                      strokeDasharray="3 2"
                    />
                  )}

                  {/* Processing shimmer overlay */}
                  {isProcessing && (
                    <rect x={0} y={0} width={svgW} height={svgH} fill="rgba(139,92,246,0.1)" />
                  )}
                </svg>
              </div>
            </div>

            {/* Time markers */}
            <div className="flex ml-16 mt-1 relative">
              <div className="flex-1 relative h-4">
                {hasRealAudio
                  ? [0, 0.25, 0.5, 0.75, 1].map((pct) => (
                      <span
                        key={pct}
                        className="absolute text-[11px] text-muted-foreground -translate-x-1/2"
                        style={{ left: `${pct * 100}%` }}
                      >{formatTime(duration * pct)}</span>
                    ))
                  : [
                      { label: "0:00", left: "0%" },
                      { label: "1:24", left: "34%" },
                      { label: "1:56", left: "48%" },
                      { label: "4:02", left: "100%" },
                    ].map(({ label, left }) => (
                      <span key={label} className="absolute text-[11px] text-muted-foreground -translate-x-1/2" style={{ left }}>{label}</span>
                    ))
                }
              </div>
            </div>

            {/* Hook region hint / readout */}
            <div className="ml-16 mt-2 flex items-center gap-3 text-[11px]">
              {hasRealAudio && hookRegion ? (
                <>
                  <span
                    data-testid="text-hook-region"
                    className="inline-flex items-center gap-1.5 rounded-full border border-[#ff2d78]/40 bg-[#ff2d78]/10 px-2.5 py-1 font-medium text-[#ff2d78]"
                  >
                    Hook region {hookTiming}
                  </span>
                  <button
                    data-testid="button-clear-hook-region"
                    onClick={clearHookRegion}
                    className="text-muted-foreground hover:text-foreground"
                  >
                    Clear
                  </button>
                </>
              ) : hasRealAudio ? (
                <span className="text-muted-foreground">
                  Tip: drag across the waveform to mark where the hook hits. Tap to seek.
                </span>
              ) : null}
            </div>
          </div>

          {/* Reference profile — set a target to score the hook as a comparison */}
          <ReferenceProfilePanel key={`ref-${resetKey}`} value={referenceProfile} onChange={handleReferenceChange} />

          {/* Analysis panels grid */}
          <div className="grid grid-cols-12 gap-6 mb-6">

            {/* 1. Mood & Genre (runs automatically on upload) */}
            <MoodGenrePanel key={`mood-${resetKey}`} audioFile={audioFile} onResult={handleMoodGenre} />

            {/* 2. Stem separation */}
            <StemsPanel key={`stems-${resetKey}`} audioFile={audioFile} onVocalStem={handleVocalStem} />

            {/* 3. Lyrics & structure */}
            <LyricsPanel
              key={`lyrics-${resetKey}`}
              songTitle={songTitle}
              audioFile={audioFile}
              vocalStemUrl={vocalStemUrl}
              onResult={handleLyricsResult}
              selectedHook={selectedHook}
              onHookChange={handleHookChange}
            />

            {/* 4. Hook score */}
            <HookScorePanel
              result={hookAnalysis}
              loading={hookLoading}
              error={hookError}
              canAnalyze={canAnalyze}
              onAnalyze={analyzeHook}
            />
          </div>

          {/* Row 2 */}
          <div className="grid grid-cols-12 gap-6 mb-8">
            {/* 5. AI spoken summary */}
            <CreativeDirectorPanel result={hookAnalysis} loading={hookLoading} />

            <SongstatsPanel
              spotifyTrackId={lyricsResult?.spotify_track_id ?? null}
              isrc={lyricsResult?.isrc ?? null}
              trackName={lyricsResult?.track_name ?? null}
            />

            <div className="col-span-4 bg-card rounded-xl border border-border p-5">
              <div className="flex justify-between items-center mb-4">
                <h3 className="font-bold text-sm">LIVE OPPORTUNITIES</h3>
                <span className="text-[10px] text-muted-foreground">powered by JAMBASE</span>
              </div>
              <div className="space-y-4">
                <div>
                  <div className="text-xs font-bold text-muted-foreground mb-2">NEAR YOU</div>
                  <div className="bg-accent rounded p-3 text-sm flex justify-between items-center">
                    <div>
                      <div className="font-medium">Electronic Remix Night</div>
                      <div className="text-xs text-muted-foreground">Vancouver BC • May 28 2026</div>
                    </div>
                    <Calendar className="w-4 h-4 text-muted-foreground" />
                  </div>
                </div>
                <div>
                  <div className="text-xs font-bold text-muted-foreground mb-2">OPEN REMIX CONTESTS</div>
                  <div className="space-y-2">
                    <div className="flex items-center gap-3 text-sm">
                      <div className="w-8 h-8 bg-accent rounded shrink-0"></div>
                      <div>
                        <div className="font-medium text-xs">Future Garage Challenge</div>
                        <div className="text-[10px] text-primary">Ends in 12 days</div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
              <button className="w-full mt-4 py-2 border border-border hover:bg-accent rounded text-xs font-medium">Explore Events</button>
            </div>
          </div>
        </main>

        {/* Sticky Bottom Bar */}
        <div className="absolute bottom-0 left-0 right-0 h-20 bg-card border-t border-border flex items-center justify-between px-8 z-30 shadow-[0_-10px_40px_rgba(0,0,0,0.3)]">
          <div className="flex items-center gap-8 h-full">
            <div>
              <div className="text-[10px] font-bold text-muted-foreground tracking-wider mb-0.5">HOOK</div>
              <div className="text-xs font-medium">I keep running back to you<span className="text-muted-foreground ml-1">1:24 - 1:56</span></div>
            </div>
            <div className="h-8 w-px bg-border"></div>
            <div>
              <div className="text-[10px] font-bold text-muted-foreground tracking-wider mb-0.5">VIBE</div>
              <div className="text-xs">
                {moodGenre && moodGenre.moods.length > 0
                  ? moodGenre.moods.slice(0, 3).map(humanizeLabel).join(", ")
                  : "—"}
              </div>
            </div>
            <div className="h-8 w-px bg-border"></div>
            <div>
              <div className="text-[10px] font-bold text-muted-foreground tracking-wider mb-0.5">BPM SUGGESTION</div>
              <div className="text-xs font-medium">{bpm ?? 124} <span className="text-muted-foreground">→</span> {Math.round((bpm ?? 124) / 2)} <span className="text-muted-foreground">(Half-time)</span></div>
            </div>
            <div className="h-8 w-px bg-border"></div>
            <div>
              <div className="text-[10px] font-bold text-muted-foreground tracking-wider mb-0.5">GENRE DIRECTION</div>
              <div className="text-xs font-medium text-primary">
                {moodGenre && moodGenre.genres.length > 0 ? humanizeLabel(moodGenre.genres[0]) : "—"}
              </div>
            </div>
            <div className="h-8 w-px bg-border"></div>
            <div>
              <div className="text-[10px] font-bold text-muted-foreground tracking-wider mb-0.5">KEY ELEMENTS</div>
              <div className="text-xs text-muted-foreground">Vocal chops, Ambient pads, Sidechain, Reverb tails</div>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <button className="px-5 py-2.5 rounded-lg bg-gradient-accent text-white text-sm font-bold hover:opacity-90 transition-opacity">
              Generate Remix Brief
            </button>
            <button
              onClick={handleExportBrief}
              disabled={!canExport}
              className="text-xs text-muted-foreground hover:text-foreground disabled:opacity-50 disabled:cursor-not-allowed"
            >
              Export PDF
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
