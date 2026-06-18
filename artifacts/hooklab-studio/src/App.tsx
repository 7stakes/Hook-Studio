import { Router as WouterRouter, useLocation } from "wouter";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { TrackInfoProvider } from "@/context/TrackInfoContext";
import NotFound from "@/pages/not-found";
import Studio from "@/pages/Studio";
import Trends from "@/pages/Trends";

const queryClient = new QueryClient();

function AppRoutes() {
  const [location] = useLocation();
  const path = location.replace(/\/$/, "") || "/";
  const showStudio = path === "/";
  const showTrends = path === "/trends";

  // Studio is kept mounted (just hidden) on every route so its audio playback
  // and any in-flight analysis polling continue running in the background
  // while the user views other pages.
  return (
    <>
      <div className={showStudio ? undefined : "hidden"} aria-hidden={!showStudio}>
        <Studio />
      </div>
      {showTrends && <Trends />}
      {!showStudio && !showTrends && <NotFound />}
    </>
  );
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <WouterRouter base={import.meta.env.BASE_URL.replace(/\/$/, "")}>
          <TrackInfoProvider>
            <AppRoutes />
          </TrackInfoProvider>
        </WouterRouter>
        <Toaster />
      </TooltipProvider>
    </QueryClientProvider>
  );
}

export default App;
