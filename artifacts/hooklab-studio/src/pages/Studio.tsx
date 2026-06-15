import React, { useState, useRef, useEffect, useCallback, useMemo } from "react";
import { Sidebar } from "@/components/Sidebar";
import {
  Bell, HelpCircle, MoreHorizontal, Play, Pause, Plus,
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

const NUM_BARS = 150;
const DEMO_CHORUS_START = 51;
const DEMO_CHORUS_END = 72;

export default function Studio() {
  const [audioFile, setAudioFile] = useState<File | null>(null);
  const [songTitle, setSongTitle] = useState("Running Back To You");
  const [duration, setDuration] = useState(242);
  const [currentTime, setCurrentTime] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [realWaveform, setRealWaveform] = useState<number[] | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const animFrameRef = useRef<number>(0);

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

    const objectUrl = URL.createObjectURL(file);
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
      const globalPeak = Math.max(...bars, 0.001);
      setRealWaveform(bars.map((v) => v / globalPeak));
    } catch {
      // fallback: keep demo waveform
    }
    setIsProcessing(false);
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
        <header className="h-16 border-b border-border flex items-center justify-between px-8 sticky top-0 bg-background/80 backdrop-blur-md z-20">
          <nav className="flex items-center gap-8">
            <a href="#" className="text-sm font-medium text-primary border-b-2 border-primary h-16 flex items-center">Studio</a>
            <a href="#" className="text-sm font-medium text-muted-foreground hover:text-foreground">Explore</a>
            <a href="#" className="text-sm font-medium text-muted-foreground hover:text-foreground">Trends</a>
            <a href="#" className="text-sm font-medium text-muted-foreground hover:text-foreground">Projects</a>
            <a href="#" className="text-sm font-medium text-muted-foreground hover:text-foreground">My Library</a>
          </nav>
          <div className="flex items-center gap-4">
            <button className="px-4 py-1.5 rounded-md bg-gradient-accent text-white text-xs font-bold">Upgrade to Pro</button>
            <HelpCircle className="w-5 h-5 text-muted-foreground hover:text-foreground cursor-pointer" />
            <Bell className="w-5 h-5 text-muted-foreground hover:text-foreground cursor-pointer" />
            <div className="w-8 h-8 rounded-full bg-accent border border-border"></div>
          </div>
        </header>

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
                        <span>{formatTime(duration)}</span>
                        {isProcessing && <span className="text-primary animate-pulse ml-1">Analyzing...</span>}
                      </>
                    : <>
                        <span className="text-foreground font-medium">Artist Name</span>
                        <span>•</span>
                        <span>B Minor</span>
                        <span>•</span>
                        <span>124 BPM</span>
                        <span>•</span>
                        <span>4:02</span>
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
              <button className="px-4 py-2 border border-border hover:bg-accent text-white rounded-md text-sm font-medium">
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

                {/* Waveform SVG — clickable to seek */}
                <svg
                  viewBox={`0 0 ${svgW} ${svgH}`}
                  preserveAspectRatio="none"
                  className="absolute inset-0 w-full cursor-pointer"
                  style={{ marginTop: "20px", height: "calc(100% - 20px)" }}
                  onClick={(e) => {
                    const rect = e.currentTarget.getBoundingClientRect();
                    seekTo((e.clientX - rect.left) / rect.width);
                  }}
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
          </div>

          {/* Analysis panels grid */}
          <div className="grid grid-cols-12 gap-6 mb-6">

            {/* Lyrics */}
            <div className="col-span-3 bg-card rounded-xl border border-border p-5 flex flex-col">
              <div className="flex justify-between items-center mb-4">
                <h3 className="font-bold text-sm">LYRICS & STRUCTURE</h3>
                <span className="text-[10px] text-muted-foreground">powered by musixmatch</span>
              </div>
              <div className="flex gap-4 border-b border-border mb-4">
                <button className="text-sm font-medium text-primary border-b-2 border-primary pb-2">Lyrics</button>
                <button className="text-sm font-medium text-muted-foreground pb-2">Structure</button>
              </div>
              <div className="space-y-3 flex-1 overflow-y-auto text-sm">
                <div className="flex gap-3 text-muted-foreground"><span className="w-10 text-xs">0:00</span><span>Intro</span></div>
                <div className="flex gap-3 text-muted-foreground"><span className="w-10 text-xs">0:15</span><span>Verse 1</span></div>
                <div className="flex gap-3 text-muted-foreground"><span className="w-10 text-xs">0:45</span><span>Pre-Chorus</span></div>
                <div className="flex gap-3 bg-primary/10 text-primary p-2 rounded -mx-2"><span className="w-10 text-xs">1:24</span><span className="font-medium">Chorus: I keep running back to you</span></div>
                <div className="flex gap-3 text-muted-foreground"><span className="w-10 text-xs">1:56</span><span>Verse 2</span></div>
                <div className="flex gap-3 text-muted-foreground"><span className="w-10 text-xs">2:28</span><span>Pre-Chorus</span></div>
                <div className="flex gap-3 text-muted-foreground"><span className="w-10 text-xs">2:44</span><span>Chorus</span></div>
                <div className="flex gap-3 text-muted-foreground"><span className="w-10 text-xs">3:16</span><span>Bridge</span></div>
              </div>
              <button className="w-full mt-4 py-2 border border-dashed border-border rounded text-xs font-medium text-muted-foreground hover:text-foreground">+ Add Note</button>
            </div>

            {/* Mood & Genre */}
            <div className="col-span-3 bg-card rounded-xl border border-border p-5">
              <div className="flex justify-between items-center mb-6">
                <h3 className="font-bold text-sm">MOOD & GENRE</h3>
                <span className="text-[10px] text-muted-foreground">powered by cyanite</span>
              </div>
              <div className="flex flex-wrap gap-2 mb-6">
                <span className="px-3 py-1 bg-accent rounded-full text-xs font-medium">Melancholic <span className="text-muted-foreground">87%</span></span>
                <span className="px-3 py-1 bg-accent rounded-full text-xs font-medium">Dreamy <span className="text-muted-foreground">76%</span></span>
                <span className="px-3 py-1 bg-accent rounded-full text-xs font-medium">Introspective <span className="text-muted-foreground">71%</span></span>
              </div>
              <h4 className="text-xs font-bold text-muted-foreground mb-3 tracking-wider">GENRE CLASSIFICATION</h4>
              <div className="space-y-3 mb-6">
                <div>
                  <div className="flex justify-between text-xs mb-1"><span>Future Garage</span><span>87%</span></div>
                  <div className="h-1.5 w-full bg-accent rounded-full overflow-hidden"><div className="h-full bg-gradient-accent w-[87%]"></div></div>
                </div>
                <div>
                  <div className="flex justify-between text-xs mb-1 text-muted-foreground"><span>Alternative R&B</span><span>8%</span></div>
                  <div className="h-1.5 w-full bg-accent rounded-full overflow-hidden"><div className="h-full bg-muted-foreground/50 w-[8%]"></div></div>
                </div>
                <div>
                  <div className="flex justify-between text-xs mb-1 text-muted-foreground"><span>Ambient Pop</span><span>5%</span></div>
                  <div className="h-1.5 w-full bg-accent rounded-full overflow-hidden"><div className="h-full bg-muted-foreground/50 w-[5%]"></div></div>
                </div>
              </div>
              <h4 className="text-xs font-bold text-muted-foreground mb-3 tracking-wider">SIMILAR ARTISTS</h4>
              <div className="flex -space-x-2 mb-6">
                {[1,2,3,4,5].map(i => (<div key={i} className="w-8 h-8 rounded-full bg-accent border-2 border-card"></div>))}
              </div>
              <button className="w-full py-2 bg-accent hover:bg-accent/80 rounded text-xs font-medium">View Full Analysis</button>
            </div>

            {/* Stems */}
            <div className="col-span-3 bg-card rounded-xl border border-border p-5">
              <div className="flex justify-between items-center mb-6">
                <h3 className="font-bold text-sm">STEMS SEPARATION</h3>
                <span className="text-[10px] text-muted-foreground">powered by LALAL.AI</span>
              </div>
              <div className="space-y-4 mb-6">
                {[
                  { l: "V", n: "Vocals", c: "text-pink-500" },
                  { l: "D", n: "Drums", c: "text-orange-500" },
                  { l: "B", n: "Bass", c: "text-green-400" },
                  { l: "I", n: "Instruments", c: "text-cyan-400" },
                  { l: "O", n: "Other", c: "text-purple-500" },
                ].map((s, i) => (
                  <div key={i} className="flex items-center gap-3">
                    <div className={`w-6 h-6 rounded flex items-center justify-center text-xs font-bold bg-accent ${s.c}`}>{s.l}</div>
                    <span className="text-sm font-medium w-20">{s.n}</span>
                    <div className="flex-1 h-4 relative opacity-60">
                      <svg preserveAspectRatio="none" viewBox="0 0 100 10" className="w-full h-full stroke-current fill-none" strokeWidth="1">
                        <polyline points="0,5 10,2 20,8 30,3 40,7 50,1 60,9 70,4 80,6 90,2 100,5" className={s.c} />
                      </svg>
                    </div>
                    <button className="w-6 h-6 rounded bg-accent hover:bg-accent/80 text-xs font-bold flex items-center justify-center">S</button>
                    <button className="w-6 h-6 rounded bg-accent hover:bg-accent/80 text-xs flex items-center justify-center"><Download className="w-3 h-3" /></button>
                  </div>
                ))}
              </div>
              <button className="w-full py-2 bg-accent hover:bg-accent/80 rounded text-xs font-medium">Download All Stems</button>
            </div>

            {/* Hook Score */}
            <div className="col-span-3 bg-card rounded-xl border border-border p-5 flex flex-col items-center justify-center">
              <h3 className="font-bold text-sm mb-6 self-start w-full text-center">OVERALL HOOK SCORE</h3>
              <div className="relative w-32 h-32 mb-6">
                <svg className="w-full h-full transform -rotate-90" viewBox="0 0 100 100">
                  <circle cx="50" cy="50" r="45" fill="none" stroke="currentColor" strokeWidth="8" className="text-accent" />
                  <circle cx="50" cy="50" r="45" fill="none" stroke="url(#scoreGrad)" strokeWidth="8" strokeDasharray="283" strokeDashoffset="22" className="drop-shadow-[0_0_8px_rgba(255,45,120,0.5)]" />
                  <defs>
                    <linearGradient id="scoreGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                      <stop offset="0%" stopColor="#ff2d78" />
                      <stop offset="100%" stopColor="#8b5cf6" />
                    </linearGradient>
                  </defs>
                </svg>
                <div className="absolute inset-0 flex items-center justify-center flex-col">
                  <span className="text-3xl font-bold">92</span>
                  <span className="text-[10px] text-muted-foreground">/100</span>
                </div>
              </div>
              <div className="text-emerald-400 text-sm font-bold bg-emerald-400/10 px-4 py-1 rounded-full mb-6">Very Strong Hook</div>
              <div className="w-full space-y-2 text-sm">
                <div className="flex justify-between items-center"><span className="text-muted-foreground">Catchiness</span><span className="font-medium">92</span></div>
                <div className="flex justify-between items-center"><span className="text-muted-foreground">Emotional Impact</span><span className="font-medium">88</span></div>
                <div className="flex justify-between items-center"><span className="text-muted-foreground">Repetition</span><span className="font-medium">91</span></div>
                <div className="flex justify-between items-center"><span className="text-muted-foreground">Remix Potential</span><span className="font-medium text-primary">94</span></div>
              </div>
            </div>
          </div>

          {/* Row 2 */}
          <div className="grid grid-cols-12 gap-6 mb-8">
            <div className="col-span-4 bg-card rounded-xl border border-border p-5">
              <div className="flex justify-between items-center mb-4">
                <h3 className="font-bold text-sm">AI CREATIVE DIRECTOR</h3>
                <span className="text-[10px] text-muted-foreground">powered by ElevenLabs</span>
              </div>
              <div className="flex gap-4">
                <button className="w-12 h-12 rounded-full bg-accent flex items-center justify-center shrink-0">
                  <Play className="w-5 h-5 ml-1 text-primary" />
                </button>
                <p className="text-sm text-muted-foreground leading-relaxed italic">
                  "This hook is emotionally strong and highly repeatable. Consider a halftime transition before the second chorus to maximize impact. Ambient pads or filtered vocals would elevate the mood."
                </p>
              </div>
              <div className="mt-4 flex gap-3">
                <button className="flex-1 py-2 bg-accent hover:bg-accent/80 rounded text-xs font-medium">Play Advice</button>
                <button className="flex-1 py-2 border border-border hover:bg-accent rounded text-xs font-medium">Regenerate</button>
              </div>
            </div>

            <div className="col-span-4 bg-card rounded-xl border border-border p-5">
              <div className="flex justify-between items-center mb-4">
                <h3 className="font-bold text-sm">TREND & MARKET INSIGHTS</h3>
                <span className="text-[10px] text-muted-foreground">powered by Songstats</span>
              </div>
              <div className="flex justify-between items-center mb-4">
                <div><div className="text-xs text-muted-foreground mb-1">VIRAL POTENTIAL</div><div className="text-sm font-bold text-emerald-400">High</div></div>
                <div><div className="text-xs text-muted-foreground mb-1">EST. STREAM POTENTIAL</div><div className="text-sm font-bold text-primary">Very High</div></div>
              </div>
              <div className="space-y-2">
                <div className="text-xs font-bold text-muted-foreground">TOP TRENDING GENRES</div>
                <div className="text-sm flex justify-between"><span className="text-primary font-medium">#1 Future Garage</span><span>↑</span></div>
                <div className="text-sm flex justify-between text-muted-foreground"><span>#2 Melodic House</span><span>↑</span></div>
                <div className="text-sm flex justify-between text-muted-foreground"><span>#3 Alternative R&B</span><span></span></div>
              </div>
              <button className="w-full mt-4 py-2 border border-border hover:bg-accent rounded text-xs font-medium">View Full Report</button>
            </div>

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
              <div className="text-xs">Melancholic, Dreamy, Introspective</div>
            </div>
            <div className="h-8 w-px bg-border"></div>
            <div>
              <div className="text-[10px] font-bold text-muted-foreground tracking-wider mb-0.5">BPM SUGGESTION</div>
              <div className="text-xs font-medium">124 <span className="text-muted-foreground">→</span> 62 <span className="text-muted-foreground">(Half-time)</span></div>
            </div>
            <div className="h-8 w-px bg-border"></div>
            <div>
              <div className="text-[10px] font-bold text-muted-foreground tracking-wider mb-0.5">GENRE DIRECTION</div>
              <div className="text-xs font-medium text-primary">Future Garage</div>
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
            <button className="text-xs text-muted-foreground hover:text-foreground">Export PDF</button>
          </div>
        </div>
      </div>
    </div>
  );
}
