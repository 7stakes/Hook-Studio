import { createContext, useContext, useState, type ReactNode } from "react";

/**
 * Basic, lightweight track metadata that should persist while the user moves
 * between pages (Studio <-> Trends). The heavy analysis state and in-flight
 * polling live inside the Studio subtree, which is kept mounted across
 * navigation (see App.tsx), so this context only carries the small summary
 * fields other pages need to read.
 */
export interface TrackInfo {
  hasRealAudio: boolean;
  songTitle: string;
  musicalKey: string | null;
  bpm: number | null;
  duration: number;
  isProcessing: boolean;
}

export const DEFAULT_TRACK_INFO: TrackInfo = {
  hasRealAudio: false,
  songTitle: "Musicathon 2026 Rocks!!!",
  musicalKey: null,
  bpm: null,
  duration: 242,
  isProcessing: false,
};

interface TrackInfoContextValue {
  info: TrackInfo;
  setInfo: (info: TrackInfo) => void;
}

const TrackInfoContext = createContext<TrackInfoContextValue | null>(null);

export function TrackInfoProvider({ children }: { children: ReactNode }) {
  const [info, setInfo] = useState<TrackInfo>(DEFAULT_TRACK_INFO);
  return (
    <TrackInfoContext.Provider value={{ info, setInfo }}>
      {children}
    </TrackInfoContext.Provider>
  );
}

export function useTrackInfo(): TrackInfoContextValue {
  const ctx = useContext(TrackInfoContext);
  if (!ctx) {
    throw new Error("useTrackInfo must be used within a TrackInfoProvider");
  }
  return ctx;
}
