import { useState } from "react";
import { Target, Loader2, X, Check, AlertCircle, Pencil } from "lucide-react";

export interface ReferenceProfile {
  genre: string | null;
  artistName: string | null;
  trackName: string | null;
  matched: boolean;
  hasLyrics: boolean;
  hasStats: boolean;
  lyrics: string | null;
  marketSummary: string | null;
  note: string;
}

interface ReferenceProfilePanelProps {
  value: ReferenceProfile | null;
  onChange: (profile: ReferenceProfile | null) => void;
}

const BASE = import.meta.env.BASE_URL?.replace(/\/$/, "") ?? "";

export default function ReferenceProfilePanel({ value, onChange }: ReferenceProfilePanelProps) {
  const [editing, setEditing] = useState(false);
  const [genre, setGenre] = useState("");
  const [artist, setArtist] = useState("");
  const [track, setTrack] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const canSubmit = !!(genre.trim() || artist.trim() || track.trim());
  const showForm = editing || !value;

  const resolve = async () => {
    if (!canSubmit || loading) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`${BASE}/api/reference-profile`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          genre: genre.trim() || undefined,
          artist: artist.trim() || undefined,
          track: track.trim() || undefined,
        }),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(body.error || `Request failed (${res.status})`);
      }
      const data = (await res.json()) as ReferenceProfile;
      onChange(data);
      setEditing(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not set the reference profile");
    } finally {
      setLoading(false);
    }
  };

  const startEdit = () => {
    setGenre(value?.genre ?? "");
    setArtist(value?.artistName ?? "");
    setTrack(value?.trackName ?? "");
    setError(null);
    setEditing(true);
  };

  const clear = () => {
    onChange(null);
    setGenre("");
    setArtist("");
    setTrack("");
    setError(null);
    setEditing(false);
  };

  return (
    <div className="mb-8 bg-card rounded-xl border border-border p-5">
      <div className="flex items-center justify-between mb-1">
        <div className="flex items-center gap-2">
          <Target className="w-4 h-4 text-primary" />
          <h3 className="font-bold text-sm">REFERENCE PROFILE</h3>
          <span className="text-[10px] text-muted-foreground">optional</span>
        </div>
        {value && !editing && (
          <div className="flex items-center gap-2">
            <button
              onClick={startEdit}
              data-testid="button-edit-reference"
              className="text-[11px] text-muted-foreground hover:text-foreground flex items-center gap-1"
            >
              <Pencil className="w-3 h-3" /> Change
            </button>
            <button
              onClick={clear}
              data-testid="button-clear-reference"
              className="text-[11px] text-muted-foreground hover:text-rose-400 flex items-center gap-1"
            >
              <X className="w-3 h-3" /> Clear
            </button>
          </div>
        )}
      </div>

      <p className="text-xs text-muted-foreground mb-4">
        Set a target genre and a reference artist &amp; track to score this hook as a comparison —
        framed as &ldquo;reminiscent of&rdquo; your reference.
      </p>

      {showForm ? (
        <>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-[10px] font-bold text-muted-foreground mb-1 tracking-wider">
                TARGET GENRE
              </label>
              <input
                value={genre}
                onChange={(e) => setGenre(e.target.value)}
                placeholder="e.g. Synth-pop"
                data-testid="input-reference-genre"
                className="w-full bg-background border border-border rounded-md px-3 py-2 text-sm focus:outline-none focus:border-primary/50"
              />
            </div>
            <div>
              <label className="block text-[10px] font-bold text-muted-foreground mb-1 tracking-wider">
                REFERENCE ARTIST
              </label>
              <input
                value={artist}
                onChange={(e) => setArtist(e.target.value)}
                placeholder="e.g. Taylor Swift"
                data-testid="input-reference-artist"
                className="w-full bg-background border border-border rounded-md px-3 py-2 text-sm focus:outline-none focus:border-primary/50"
              />
            </div>
            <div>
              <label className="block text-[10px] font-bold text-muted-foreground mb-1 tracking-wider">
                REFERENCE TRACK
              </label>
              <input
                value={track}
                onChange={(e) => setTrack(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter") resolve(); }}
                placeholder="e.g. Cruel Summer"
                data-testid="input-reference-track"
                className="w-full bg-background border border-border rounded-md px-3 py-2 text-sm focus:outline-none focus:border-primary/50"
              />
            </div>
          </div>

          {error && (
            <p className="mt-3 text-[11px] text-rose-400 flex items-center gap-1" data-testid="text-reference-error">
              <AlertCircle className="w-3 h-3" /> {error}
            </p>
          )}

          <div className="flex items-center gap-3 mt-4">
            <button
              onClick={resolve}
              disabled={!canSubmit || loading}
              data-testid="button-set-reference"
              className="px-4 py-2 rounded-md bg-gradient-accent text-white text-xs font-bold flex items-center gap-1.5 hover:opacity-90 disabled:opacity-40 disabled:cursor-not-allowed"
            >
              {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Target className="w-3.5 h-3.5" />}
              {loading ? "Resolving…" : "Set Reference"}
            </button>
            {value && (
              <button
                onClick={() => { setEditing(false); setError(null); }}
                className="text-xs text-muted-foreground hover:text-foreground"
              >
                Cancel
              </button>
            )}
          </div>
        </>
      ) : (
        <div className="flex items-start gap-3" data-testid="reference-summary">
          <div className="w-8 h-8 rounded-full bg-primary/10 flex items-center justify-center shrink-0">
            <Check className="w-4 h-4 text-primary" />
          </div>
          <div className="min-w-0">
            <div className="text-sm font-medium" data-testid="text-reference-target">
              {value!.trackName
                ? <>Comparing against: <span className="text-primary">{value!.trackName}</span>{value!.artistName ? <> — {value!.artistName}</> : null}</>
                : value!.artistName
                  ? <>In the lane of <span className="text-primary">{value!.artistName}</span></>
                  : <>Target genre set</>}
            </div>
            <div className="flex flex-wrap items-center gap-2 mt-1.5">
              {value!.genre && (
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-accent text-muted-foreground">
                  {value!.genre}
                </span>
              )}
              {value!.hasLyrics && (
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-400/10 text-emerald-400">
                  lyrics ✓
                </span>
              )}
              {value!.hasStats && (
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-400/10 text-emerald-400">
                  market data ✓
                </span>
              )}
            </div>
            {value!.marketSummary && (
              <p className="text-[11px] text-muted-foreground mt-1.5" data-testid="text-reference-market">
                {value!.marketSummary}
              </p>
            )}
            <p className="text-[11px] text-muted-foreground mt-1 italic">{value!.note}</p>
          </div>
        </div>
      )}
    </div>
  );
}
