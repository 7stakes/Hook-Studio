import { useState } from "react";
import {
  ResponsiveContainer,
  RadarChart,
  PolarGrid,
  PolarAngleAxis,
  PolarRadiusAxis,
  Radar,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from "recharts";
import {
  TrendingUp,
  TrendingDown,
  Sparkles,
  Trophy,
  Activity,
  Gauge,
  Info,
} from "lucide-react";
import { Sidebar } from "@/components/Sidebar";
import { TopNav } from "@/components/TopNav";
import { useTrackInfo } from "@/context/TrackInfoContext";

const PINK = "#ff2d78";
const PURPLE = "#8b5cf6";
const CYAN = "#22d3ee";
const AXIS = "#6b7280";
const GRID = "rgba(255,255,255,0.07)";

const FALLBACK_TRACK = "Musicathon 2026 Rocks!!!";
const FALLBACK_BPM = 124;
const FALLBACK_KEY = "C# Minor";
const COHORT_SIZE = 24;

const tooltipStyle = {
  background: "hsl(240 10% 8%)",
  border: "1px solid hsl(240 5% 18%)",
  borderRadius: 8,
  fontSize: 12,
  color: "#fff",
} as const;

const radarData = [
  { feature: "Energy", you: 84, cohort: 72 },
  { feature: "Danceability", you: 78, cohort: 69 },
  { feature: "Valence", you: 61, cohort: 58 },
  { feature: "Hookiness", you: 88, cohort: 71 },
  { feature: "Vocal Presence", you: 74, cohort: 66 },
  { feature: "Acousticness", you: 32, cohort: 41 },
];

const percentileData = [
  { feature: "Hook Strength", percentile: 88 },
  { feature: "Energy", percentile: 81 },
  { feature: "Danceability", percentile: 74 },
  { feature: "Vocal Presence", percentile: 69 },
  { feature: "Valence", percentile: 57 },
  { feature: "Acousticness", percentile: 34 },
];

const trajectoryData = [
  { week: "W1", you: 4.2, cohort: 3.8 },
  { week: "W2", you: 8.9, cohort: 7.1 },
  { week: "W3", you: 17.4, cohort: 12.6 },
  { week: "W4", you: 28.1, cohort: 19.0 },
  { week: "W5", you: 41.7, cohort: 25.8 },
  { week: "W6", you: 55.3, cohort: 31.4 },
  { week: "W7", you: 68.9, cohort: 36.2 },
  { week: "W8", you: 82.6, cohort: 40.1 },
];

type SimilarTrack = {
  title: string;
  artist: string;
  match: number;
  bpm: number;
  key: string;
  mood: string;
  hook: number;
  streams: string;
  delta: number;
};

const similarTracks: SimilarTrack[] = [
  { title: "Midnight Drive", artist: "Kova", match: 94, bpm: 123, key: "C# min", mood: "Dreamy", hook: 85, streams: "612K", delta: 12.4 },
  { title: "Paper Lights", artist: "Sable Moon", match: 91, bpm: 126, key: "D# min", mood: "Euphoric", hook: 81, streams: "548K", delta: 8.1 },
  { title: "Hold the Line", artist: "Avion", match: 89, bpm: 122, key: "C# min", mood: "Energetic", hook: 79, streams: "923K", delta: 21.7 },
  { title: "Slow Tides", artist: "Marlow", match: 86, bpm: 120, key: "B min", mood: "Chilled", hook: 72, streams: "287K", delta: -3.2 },
  { title: "Echoes of You", artist: "Nyra", match: 84, bpm: 124, key: "C# min", mood: "Melancholic", hook: 77, streams: "401K", delta: 5.6 },
  { title: "Runaway State", artist: "Pulse Theory", match: 82, bpm: 128, key: "F min", mood: "Driving", hook: 83, streams: "1.2M", delta: 34.9 },
  { title: "Glass Hours", artist: "Lune", match: 79, bpm: 121, key: "C# min", mood: "Dreamy", hook: 70, streams: "194K", delta: -1.8 },
];

function KpiCard({
  icon,
  label,
  value,
  sub,
  accent,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  sub: React.ReactNode;
  accent: string;
}) {
  return (
    <div className="bg-card rounded-xl border border-border p-5 flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <span className="text-[11px] uppercase tracking-wider font-bold text-muted-foreground">
          {label}
        </span>
        <span
          className="w-8 h-8 rounded-lg flex items-center justify-center"
          style={{ background: `${accent}1a`, color: accent }}
        >
          {icon}
        </span>
      </div>
      <div className="text-3xl font-bold leading-none">{value}</div>
      <div className="text-xs text-muted-foreground">{sub}</div>
    </div>
  );
}

export default function Trends() {
  const [range, setRange] = useState<"8w" | "12w">("8w");
  const { info } = useTrackInfo();

  const trackName = info.hasRealAudio ? info.songTitle : FALLBACK_TRACK;
  const displayBpm = info.bpm ?? FALLBACK_BPM;
  const displayKey = info.musicalKey ?? FALLBACK_KEY;
  const cohortLabel = `Future Garage · ${displayBpm} BPM · ${displayKey}`;

  return (
    <div className="min-h-screen bg-background text-foreground flex">
      <Sidebar />
      <div className="flex-1 ml-[240px] flex flex-col min-h-screen">
        <TopNav />

        <main className="flex-1 p-8 overflow-y-auto">
          {/* Page header */}
          <div className="flex items-start justify-between mb-6 gap-4 flex-wrap">
            <div>
              <h1 className="text-2xl font-bold flex items-center gap-2">
                Trends
                <span className="text-gradient-accent">·</span>
                <span className="text-muted-foreground font-medium text-lg">
                  {trackName}
                </span>
              </h1>
              <p className="text-sm text-muted-foreground mt-1">
                How your audio compares to a sampling of{" "}
                <span className="text-foreground font-medium">{COHORT_SIZE} similar tracks</span> —{" "}
                {cohortLabel}
              </p>
            </div>
            <div className="flex items-center gap-2 text-xs px-3 py-1.5 rounded-full border border-primary/30 bg-primary/10 text-primary font-medium">
              <Sparkles className="w-3.5 h-3.5" />
              Demo data
            </div>
          </div>

          {/* KPI row */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
            <KpiCard
              accent={PINK}
              icon={<Trophy className="w-4 h-4" />}
              label="Overall Match"
              value="Top 18%"
              sub={<>Ranks above {100 - 18}% of the cohort</>}
            />
            <KpiCard
              accent={PURPLE}
              icon={<Sparkles className="w-4 h-4" />}
              label="Hook Strength"
              value="88"
              sub={
                <span className="inline-flex items-center gap-1 text-emerald-400">
                  <TrendingUp className="w-3 h-3" /> +17 vs cohort avg (71)
                </span>
              }
            />
            <KpiCard
              accent={CYAN}
              icon={<Activity className="w-4 h-4" />}
              label="Energy"
              value="84"
              sub={
                <span className="inline-flex items-center gap-1 text-emerald-400">
                  <TrendingUp className="w-3 h-3" /> +12 vs cohort avg (72)
                </span>
              }
            />
            <KpiCard
              accent="#ffbf00"
              icon={<Gauge className="w-4 h-4" />}
              label="Tempo Fit"
              value={`${displayBpm} BPM`}
              sub={<>Right in the cohort sweet spot (120–128)</>}
            />
          </div>

          {/* Radar + percentile */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 mb-6">
            <div className="lg:col-span-5 bg-card rounded-xl border border-border p-5">
              <div className="flex items-center justify-between mb-2">
                <h2 className="font-bold">Audio DNA</h2>
                <span className="text-xs text-muted-foreground">vs cohort average</span>
              </div>
              <div className="h-[300px]">
                <ResponsiveContainer width="100%" height="100%">
                  <RadarChart data={radarData} outerRadius="72%">
                    <PolarGrid stroke={GRID} />
                    <PolarAngleAxis
                      dataKey="feature"
                      tick={{ fill: AXIS, fontSize: 11 }}
                    />
                    <PolarRadiusAxis
                      domain={[0, 100]}
                      tick={{ fill: AXIS, fontSize: 9 }}
                      axisLine={false}
                    />
                    <Radar
                      name="Cohort avg"
                      dataKey="cohort"
                      stroke={PURPLE}
                      fill={PURPLE}
                      fillOpacity={0.18}
                    />
                    <Radar
                      name={trackName}
                      dataKey="you"
                      stroke={PINK}
                      fill={PINK}
                      fillOpacity={0.35}
                    />
                    <Legend
                      wrapperStyle={{ fontSize: 12 }}
                      iconType="circle"
                    />
                    <Tooltip contentStyle={tooltipStyle} />
                  </RadarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="lg:col-span-7 bg-card rounded-xl border border-border p-5">
              <div className="flex items-center justify-between mb-4">
                <h2 className="font-bold">Where you rank</h2>
                <span className="text-xs text-muted-foreground">
                  percentile across the cohort
                </span>
              </div>
              <div className="space-y-4 mt-6">
                {percentileData.map((d) => (
                  <div key={d.feature}>
                    <div className="flex items-center justify-between text-xs mb-1.5">
                      <span className="text-muted-foreground">{d.feature}</span>
                      <span className="font-bold tabular-nums">{d.percentile}th</span>
                    </div>
                    <div className="h-2.5 rounded-full bg-accent overflow-hidden">
                      <div
                        className="h-full rounded-full bg-gradient-accent"
                        style={{ width: `${d.percentile}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
              <p className="flex items-center gap-1.5 text-[11px] text-muted-foreground mt-6">
                <Info className="w-3.5 h-3.5" />
                Higher percentile means your track scores above more of the sampled tracks.
              </p>
            </div>
          </div>

          {/* Trajectory */}
          <div className="bg-card rounded-xl border border-border p-5 mb-6">
            <div className="flex items-center justify-between mb-4 flex-wrap gap-2">
              <div>
                <h2 className="font-bold">Projected streaming trajectory</h2>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Cumulative streams (thousands) — your track vs cohort median
                </p>
              </div>
              <div className="flex items-center gap-1 text-xs bg-accent rounded-lg p-0.5">
                {(["8w", "12w"] as const).map((r) => (
                  <button
                    key={r}
                    onClick={() => setRange(r)}
                    className={`px-3 py-1 rounded-md font-medium transition-colors ${
                      range === r
                        ? "bg-primary text-white"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {r === "8w" ? "8 weeks" : "12 weeks"}
                  </button>
                ))}
              </div>
            </div>
            <div className="h-[280px]">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart
                  data={
                    range === "8w"
                      ? trajectoryData
                      : [
                          ...trajectoryData,
                          { week: "W9", you: 95.1, cohort: 43.0 },
                          { week: "W10", you: 106.8, cohort: 45.2 },
                          { week: "W11", you: 117.0, cohort: 46.9 },
                          { week: "W12", you: 125.4, cohort: 48.1 },
                        ]
                  }
                  margin={{ top: 8, right: 8, left: -16, bottom: 0 }}
                >
                  <defs>
                    <linearGradient id="youLine" x1="0" y1="0" x2="1" y2="0">
                      <stop offset="0%" stopColor={PINK} />
                      <stop offset="100%" stopColor={PURPLE} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke={GRID} vertical={false} />
                  <XAxis
                    dataKey="week"
                    tick={{ fill: AXIS, fontSize: 11 }}
                    axisLine={{ stroke: GRID }}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fill: AXIS, fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip contentStyle={tooltipStyle} />
                  <Legend wrapperStyle={{ fontSize: 12 }} iconType="circle" />
                  <Line
                    type="monotone"
                    dataKey="cohort"
                    name="Cohort median"
                    stroke={AXIS}
                    strokeWidth={2}
                    strokeDasharray="5 4"
                    dot={false}
                  />
                  <Line
                    type="monotone"
                    dataKey="you"
                    name={trackName}
                    stroke="url(#youLine)"
                    strokeWidth={3}
                    dot={{ r: 3, fill: PINK }}
                    activeDot={{ r: 5 }}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Similar tracks table */}
          <div className="bg-card rounded-xl border border-border p-5">
            <div className="flex items-center justify-between mb-4">
              <h2 className="font-bold">Similar tracks sampled</h2>
              <span className="text-xs text-muted-foreground">{COHORT_SIZE} total · top 7 shown</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm min-w-[680px]">
                <thead>
                  <tr className="text-[11px] uppercase tracking-wider text-muted-foreground border-b border-border">
                    <th className="text-left font-semibold py-2.5 pr-4">Track</th>
                    <th className="text-left font-semibold py-2.5 px-3">Match</th>
                    <th className="text-left font-semibold py-2.5 px-3">BPM</th>
                    <th className="text-left font-semibold py-2.5 px-3">Key</th>
                    <th className="text-left font-semibold py-2.5 px-3">Mood</th>
                    <th className="text-left font-semibold py-2.5 px-3">Hook</th>
                    <th className="text-right font-semibold py-2.5 px-3">4-wk streams</th>
                    <th className="text-right font-semibold py-2.5 pl-3">Trend</th>
                  </tr>
                </thead>
                <tbody>
                  {similarTracks.map((t) => (
                    <tr
                      key={t.title}
                      className="border-b border-border/50 last:border-0 hover:bg-white/[0.02] transition-colors"
                    >
                      <td className="py-3 pr-4">
                        <div className="font-medium">{t.title}</div>
                        <div className="text-xs text-muted-foreground">{t.artist}</div>
                      </td>
                      <td className="px-3">
                        <div className="flex items-center gap-2">
                          <div className="w-14 h-1.5 rounded-full bg-accent overflow-hidden">
                            <div
                              className="h-full rounded-full bg-gradient-accent"
                              style={{ width: `${t.match}%` }}
                            />
                          </div>
                          <span className="tabular-nums text-xs font-medium">{t.match}%</span>
                        </div>
                      </td>
                      <td className="px-3 tabular-nums text-muted-foreground">{t.bpm}</td>
                      <td className="px-3 text-muted-foreground">{t.key}</td>
                      <td className="px-3">
                        <span className="text-xs px-2 py-0.5 rounded-full bg-accent text-foreground/80">
                          {t.mood}
                        </span>
                      </td>
                      <td className="px-3 tabular-nums font-medium">{t.hook}</td>
                      <td className="px-3 text-right tabular-nums text-muted-foreground">
                        {t.streams}
                      </td>
                      <td className="pl-3 text-right">
                        <span
                          className={`inline-flex items-center gap-1 tabular-nums text-xs font-medium ${
                            t.delta >= 0 ? "text-emerald-400" : "text-red-400"
                          }`}
                        >
                          {t.delta >= 0 ? (
                            <TrendingUp className="w-3.5 h-3.5" />
                          ) : (
                            <TrendingDown className="w-3.5 h-3.5" />
                          )}
                          {t.delta >= 0 ? "+" : ""}
                          {t.delta}%
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </main>
      </div>
    </div>
  );
}
