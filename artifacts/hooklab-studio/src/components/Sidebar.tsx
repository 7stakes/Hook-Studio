import React from "react";
import { 
  AudioWaveform, 
  LayoutDashboard, 
  Search, 
  FolderOpen, 
  FileText, 
  Library,
  Star,
  Zap,
  Mic,
  Activity,
  Calendar,
  Sparkles,
  PlayCircle
} from "lucide-react";

export function Sidebar() {
  return (
    <div className="w-[240px] flex-shrink-0 bg-sidebar border-r border-sidebar-border h-full flex flex-col fixed left-0 top-0 overflow-y-auto">
      <div className="p-6">
        <div className="flex items-center gap-2 mb-10">
          <AudioWaveform className="text-primary w-6 h-6" />
          <h1 className="font-bold text-lg tracking-wider text-gradient-accent">HOOKLAB</h1>
        </div>
        
        <div className="mb-8">
          <h2 className="text-[10px] uppercase font-bold text-muted-foreground mb-4 tracking-wider">Menu</h2>
          <nav className="space-y-1">
            <a href="#" className="flex items-center gap-3 px-3 py-2 rounded-md bg-accent text-accent-foreground font-medium text-sm">
              <LayoutDashboard className="w-4 h-4" />
              Dashboard
            </a>
            <a href="#" className="flex items-center gap-3 px-3 py-2 rounded-md text-muted-foreground hover:text-foreground hover:bg-white/5 font-medium text-sm transition-colors">
              <Search className="w-4 h-4" />
              Song Search
            </a>
            <a href="#" className="flex items-center gap-3 px-3 py-2 rounded-md text-muted-foreground hover:text-foreground hover:bg-white/5 font-medium text-sm transition-colors">
              <FolderOpen className="w-4 h-4" />
              My Projects
            </a>
            <a href="#" className="flex items-center gap-3 px-3 py-2 rounded-md text-muted-foreground hover:text-foreground hover:bg-white/5 font-medium text-sm transition-colors">
              <FileText className="w-4 h-4" />
              Remix Briefs
            </a>
            <a href="#" className="flex items-center gap-3 px-3 py-2 rounded-md text-muted-foreground hover:text-foreground hover:bg-white/5 font-medium text-sm transition-colors">
              <Library className="w-4 h-4" />
              Stems Library
            </a>
          </nav>
        </div>

        <div className="mb-8">
          <h2 className="text-[10px] uppercase font-bold text-muted-foreground mb-4 tracking-wider">Tools & Partners</h2>
          <div className="space-y-3">
            <div className="flex items-center gap-3">
              <div className="w-6 h-6 rounded bg-white/10 flex items-center justify-center"><Star className="w-3 h-3 text-gray-300" /></div>
              <div>
                <div className="text-xs font-bold">musixmatch</div>
                <div className="text-[10px] text-muted-foreground">Lyrics & Structure</div>
              </div>
            </div>
            <div className="flex items-center gap-3">
              <div className="w-6 h-6 rounded bg-white/10 flex items-center justify-center"><Zap className="w-3 h-3 text-cyan-400" /></div>
              <div>
                <div className="text-xs font-bold">cyanite</div>
                <div className="text-[10px] text-muted-foreground">Mood & Genre AI</div>
              </div>
            </div>
            <div className="flex items-center gap-3">
              <div className="w-6 h-6 rounded bg-white/10 flex items-center justify-center"><Activity className="w-3 h-3 text-orange-400" /></div>
              <div>
                <div className="text-xs font-bold">LALAL.AI</div>
                <div className="text-[10px] text-muted-foreground">Stem Separation</div>
              </div>
            </div>
            <div className="flex items-center gap-3">
              <div className="w-6 h-6 rounded bg-white/10 flex items-center justify-center"><Mic className="w-3 h-3 text-purple-400" /></div>
              <div>
                <div className="text-xs font-bold">ElevenLabs</div>
                <div className="text-[10px] text-muted-foreground">AI Voice & Narration</div>
              </div>
            </div>
            <div className="flex items-center gap-3">
              <div className="w-6 h-6 rounded bg-white/10 flex items-center justify-center"><Activity className="w-3 h-3 text-green-400" /></div>
              <div>
                <div className="text-xs font-bold">Songstats</div>
                <div className="text-[10px] text-muted-foreground">Trends & Analytics</div>
              </div>
            </div>
            <div className="flex items-center gap-3">
              <div className="w-6 h-6 rounded bg-white/10 flex items-center justify-center"><Calendar className="w-3 h-3 text-yellow-400" /></div>
              <div>
                <div className="text-xs font-bold">JAMBASE</div>
                <div className="text-[10px] text-muted-foreground">Live Events</div>
              </div>
            </div>
          </div>
        </div>
      </div>
      
      <div className="mt-auto p-6">
        <div className="p-4 rounded-xl border border-primary/20 bg-primary/5 relative overflow-hidden group">
          <div className="absolute inset-0 bg-gradient-accent opacity-10 group-hover:opacity-20 transition-opacity"></div>
          <h3 className="font-bold text-sm text-white mb-1">HOOKLAB PRO</h3>
          <p className="text-xs text-muted-foreground mb-3">LYRICS. INTELLIGENCE. <span className="text-gradient-accent font-bold">BETTER REMIXES.</span></p>
          <button className="w-full py-2 bg-gradient-accent text-white text-xs font-bold rounded-md hover:opacity-90 transition-opacity">
            Upgrade Now
          </button>
        </div>
      </div>
    </div>
  );
}
