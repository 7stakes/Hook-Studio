import { useEffect, useRef, useState } from "react";
import { Target, Loader2, X, Check, AlertCircle, Pencil, Search, Music, ChevronDown } from "lucide-react";
import { StepBadge } from "@/components/StepBadge";
import {
  useResolveReferenceProfile,
  useSearchReferenceTracks,
  getSearchReferenceTracksQueryKey,
  type ReferenceProfile,
  type ReferenceSuggestion,
} from "@workspace/api-client-react";

export type { ReferenceProfile };

// Curated target genres for DJs/producers. Users can still type a custom value
// — this list is a quick-pick, not a restriction.
const GENRE_OPTIONS = [
  "Pop",
  "Synth-pop",
  "Hip-Hop / Rap",
  "Trap",
  "R&B",
  "House",
  "Deep House",
  "Tech House",
  "Progressive House",
  "Afro House",
  "Melodic House & Techno",
  "Techno",
  "Trance",
  "Future Bass",
  "Dubstep",
  "Drum & Bass",
  "UK Garage",
  "EDM / Big Room",
  "Hardstyle",
  "Nu-Disco",
  "Funk",
  "Lo-fi",
  "Ambient",
  "Reggaeton",
  "Amapiano",
  "Dancehall",
  "Indie / Alternative",
  "Rock",
];

interface ReferenceProfilePanelProps {
  value: ReferenceProfile | null;
  onChange: (profile: ReferenceProfile | null) => void;
}

// Debounce a fast-changing value so we only query Musixmatch when typing pauses.
function useDebounced<T>(value: T, delayMs: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const id = setTimeout(() => setDebounced(value), delayMs);
    return () => clearTimeout(id);
  }, [value, delayMs]);
  return debounced;
}

export default function ReferenceProfilePanel({ value, onChange }: ReferenceProfilePanelProps) {
  const [editing, setEditing] = useState(false);
  const [genre, setGenre] = useState("");
  const [artist, setArtist] = useState("");
  const [track, setTrack] = useState("");
  const [error, setError] = useState<string | null>(null);
  // Which field the user is actively typing in — controls where suggestions show.
  const [suggestField, setSuggestField] = useState<"artist" | "track" | null>(null);
  // Whether the target-genre quick-pick dropdown is open.
  const [genreOpen, setGenreOpen] = useState(false);
  const suggestRef = useRef<HTMLDivElement | null>(null);
  const resolveMutation = useResolveReferenceProfile();
  const loading = resolveMutation.isPending;

  const canSubmit = !!(genre.trim() || artist.trim() || track.trim());
  const showForm = editing || !value;

  const debouncedArtist = useDebounced(artist.trim(), 300);
  const debouncedTrack = useDebounced(track.trim(), 300);
  const queryArtist = suggestField ? debouncedArtist : "";
  const queryTrack = suggestField ? debouncedTrack : "";
  const searchEnabled = !!suggestField && (queryArtist.length >= 2 || queryTrack.length >= 2);

  const searchParams = { artist: queryArtist || undefined, track: queryTrack || undefined };
  const search = useSearchReferenceTracks(searchParams, {
    query: { enabled: searchEnabled, queryKey: getSearchReferenceTracksQueryKey(searchParams) },
  });
  const suggestions = search.data?.results ?? [];
  const showSuggestions =
    !!suggestField && searchEnabled && !resolveMutation.isPending;

  const genreMatches = GENRE_OPTIONS.filter((g) =>
    g.toLowerCase().includes(genre.trim().toLowerCase()),
  );

  // Close any open dropdown when clicking outside the form region.
  useEffect(() => {
    if (!showSuggestions && !genreOpen) return;
    const onDocClick = (e: MouseEvent) => {
      if (suggestRef.current && !suggestRef.current.contains(e.target as Node)) {
        setSuggestField(null);
        setGenreOpen(false);
      }
    };
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, [showSuggestions, genreOpen]);

  const selectGenre = (g: string) => {
    setGenre(g);
    setGenreOpen(false);
  };

  const resolveWith = async (next: { genre?: string; artist?: string; track?: string }) => {
    if (resolveMutation.isPending) return;
    setSuggestField(null);
    setGenreOpen(false);
    setError(null);
    try {
      const data = await resolveMutation.mutateAsync({
        data: {
          genre: next.genre?.trim() || undefined,
          artist: next.artist?.trim() || undefined,
          track: next.track?.trim() || undefined,
        },
      });
      onChange(data);
      setEditing(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not set the reference profile");
    }
  };

  const resolve = () => {
    if (!canSubmit) return;
    resolveWith({ genre, artist, track });
  };

  // Selecting a suggestion fills the fields and locks in a confirmed reference.
  const selectSuggestion = (s: ReferenceSuggestion) => {
    setArtist(s.artistName);
    setTrack(s.trackName);
    setSuggestField(null);
    resolveWith({ genre, artist: s.artistName, track: s.trackName });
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
    setSuggestField(null);
    setGenreOpen(false);
    setEditing(false);
  };

  const renderSuggestions = () => {
    if (!showSuggestions) return null;
    return (
      <div
        className="absolute z-20 left-0 right-0 mt-1 bg-card border border-border rounded-md shadow-lg overflow-hidden"
        data-testid="reference-suggestions"
      >
        {search.isFetching && suggestions.length === 0 ? (
          <div className="px-3 py-2.5 text-[11px] text-muted-foreground flex items-center gap-1.5">
            <Loader2 className="w-3 h-3 animate-spin" /> Searching…
          </div>
        ) : suggestions.length === 0 ? (
          <div
            className="px-3 py-2.5 text-[11px] text-muted-foreground flex items-center gap-1.5"
            data-testid="reference-suggestions-empty"
          >
            <Search className="w-3 h-3" /> No matching tracks found
          </div>
        ) : (
          <ul className="max-h-60 overflow-y-auto">
            {suggestions.map((s, i) => (
              <li key={`${s.artistName}-${s.trackName}-${i}`}>
                <button
                  type="button"
                  onMouseDown={(e) => { e.preventDefault(); selectSuggestion(s); }}
                  data-testid={`reference-suggestion-${i}`}
                  className="w-full text-left px-3 py-2 flex items-center gap-2 hover:bg-accent transition-colors"
                >
                  <Music className="w-3.5 h-3.5 text-primary shrink-0" />
                  <span className="min-w-0">
                    <span className="block text-sm font-medium truncate">{s.trackName}</span>
                    <span className="block text-[11px] text-muted-foreground truncate">{s.artistName}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    );
  };

  return (
    <div className="mb-8 bg-card rounded-xl border border-border p-5">
      <div className="flex items-center justify-between mb-1">
        <div className="flex items-center gap-2">
          <StepBadge n={2} />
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
        <div ref={suggestRef}>
          <div className="grid grid-cols-3 gap-3">
            <div className="relative">
              <label className="block text-[10px] font-bold text-muted-foreground mb-1 tracking-wider">
                TARGET GENRE
              </label>
              <div className="relative">
                <input
                  value={genre}
                  onChange={(e) => { setGenre(e.target.value); setGenreOpen(true); setSuggestField(null); }}
                  onFocus={() => { setGenreOpen(true); setSuggestField(null); }}
                  onKeyDown={(e) => { if (e.key === "Escape") setGenreOpen(false); }}
                  placeholder="Pick or type a genre"
                  autoComplete="off"
                  data-testid="input-reference-genre"
                  className="w-full bg-background border border-border rounded-md pl-3 pr-8 py-2 text-sm focus:outline-none focus:border-primary/50"
                />
                <button
                  type="button"
                  tabIndex={-1}
                  aria-label="Toggle genre list"
                  onMouseDown={(e) => { e.preventDefault(); setGenreOpen((o) => !o); setSuggestField(null); }}
                  data-testid="button-genre-dropdown"
                  className="absolute inset-y-0 right-0 flex items-center px-2 text-muted-foreground hover:text-foreground"
                >
                  <ChevronDown className={`w-4 h-4 transition-transform ${genreOpen ? "rotate-180" : ""}`} />
                </button>
              </div>
              {genreOpen && (
                <div
                  className="absolute z-20 left-0 right-0 mt-1 bg-card border border-border rounded-md shadow-lg overflow-hidden"
                  data-testid="genre-options"
                >
                  {genreMatches.length === 0 ? (
                    <div className="px-3 py-2.5 text-[11px] text-muted-foreground">
                      No preset match — your custom genre will be used.
                    </div>
                  ) : (
                    <ul className="max-h-60 overflow-y-auto">
                      {genreMatches.map((g, i) => (
                        <li key={g}>
                          <button
                            type="button"
                            onMouseDown={(e) => { e.preventDefault(); selectGenre(g); }}
                            data-testid={`genre-option-${i}`}
                            className={`w-full text-left px-3 py-2 text-sm hover:bg-accent transition-colors ${
                              genre.trim().toLowerCase() === g.toLowerCase() ? "text-primary font-medium" : ""
                            }`}
                          >
                            {g}
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>
            <div className="relative">
              <label className="block text-[10px] font-bold text-muted-foreground mb-1 tracking-wider">
                REFERENCE ARTIST
              </label>
              <input
                value={artist}
                onChange={(e) => { setArtist(e.target.value); setSuggestField("artist"); }}
                onFocus={() => setSuggestField("artist")}
                onKeyDown={(e) => { if (e.key === "Escape") setSuggestField(null); }}
                placeholder="e.g. Taylor Swift"
                autoComplete="off"
                data-testid="input-reference-artist"
                className="w-full bg-background border border-border rounded-md px-3 py-2 text-sm focus:outline-none focus:border-primary/50"
              />
              {suggestField === "artist" && renderSuggestions()}
            </div>
            <div className="relative">
              <label className="block text-[10px] font-bold text-muted-foreground mb-1 tracking-wider">
                REFERENCE TRACK
              </label>
              <input
                value={track}
                onChange={(e) => { setTrack(e.target.value); setSuggestField("track"); }}
                onFocus={() => setSuggestField("track")}
                onKeyDown={(e) => {
                  if (e.key === "Enter") resolve();
                  if (e.key === "Escape") setSuggestField(null);
                }}
                placeholder="e.g. Cruel Summer"
                autoComplete="off"
                data-testid="input-reference-track"
                className="w-full bg-background border border-border rounded-md px-3 py-2 text-sm focus:outline-none focus:border-primary/50"
              />
              {suggestField === "track" && renderSuggestions()}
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
        </div>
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
