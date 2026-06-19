import { useEffect, useRef, useState } from "react";
import {
  Bell,
  TrendingUp,
  TrendingDown,
  ListMusic,
  Sparkles,
  Play,
  Check,
} from "lucide-react";

type NotificationKind = "rank_up" | "rank_down" | "playlist" | "score" | "streams";

interface AppNotification {
  id: string;
  kind: NotificationKind;
  title: string;
  detail: string;
  time: string;
  unread: boolean;
}

const ICONS: Record<
  NotificationKind,
  { Icon: typeof Bell; tint: string; bg: string }
> = {
  rank_up: { Icon: TrendingUp, tint: "text-emerald-400", bg: "bg-emerald-500/15" },
  rank_down: { Icon: TrendingDown, tint: "text-rose-400", bg: "bg-rose-500/15" },
  playlist: { Icon: ListMusic, tint: "text-violet-400", bg: "bg-violet-500/15" },
  score: { Icon: Sparkles, tint: "text-primary", bg: "bg-primary/15" },
  streams: { Icon: Play, tint: "text-sky-400", bg: "bg-sky-500/15" },
};

// Demo notifications modelled on the metrics HookLab surfaces (Songstats rank &
// streams, playlist placements, and the AI hook score).
const INITIAL_NOTIFICATIONS: AppNotification[] = [
  {
    id: "n1",
    kind: "rank_up",
    title: "Your rank climbed to #3 in House",
    detail: "“Musicathon 2026 Rocks!!!” jumped 5 spots on the weekly House chart.",
    time: "2h ago",
    unread: true,
  },
  {
    id: "n2",
    kind: "playlist",
    title: "Added to an editorial playlist",
    detail: "Picked up by “Fresh House” — 184K followers.",
    time: "5h ago",
    unread: true,
  },
  {
    id: "n3",
    kind: "score",
    title: "New high hook score: 87",
    detail: "Your latest hook beat your previous best of 81.",
    time: "Yesterday",
    unread: true,
  },
  {
    id: "n4",
    kind: "streams",
    title: "Passed 10K Spotify streams",
    detail: "“Musicathon 2026 Rocks!!!” crossed 10,420 streams this week.",
    time: "2d ago",
    unread: false,
  },
  {
    id: "n5",
    kind: "rank_down",
    title: "Slipped 2 spots in Nu-Disco",
    detail: "Now #14 — momentum cooling after last week's spike.",
    time: "3d ago",
    unread: false,
  },
];

export function NotificationsMenu() {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<AppNotification[]>(INITIAL_NOTIFICATIONS);
  const ref = useRef<HTMLDivElement>(null);

  const unreadCount = items.filter((n) => n.unread).length;

  useEffect(() => {
    if (!open) return;
    const onDocClick = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDocClick);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDocClick);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const markAllRead = () =>
    setItems((prev) => prev.map((n) => ({ ...n, unread: false })));

  const markRead = (id: string) =>
    setItems((prev) => prev.map((n) => (n.id === id ? { ...n, unread: false } : n)));

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        aria-label="Notifications"
        aria-expanded={open}
        data-testid="button-notifications"
        onClick={() => setOpen((o) => !o)}
        className="relative p-1 text-muted-foreground hover:text-foreground transition-colors"
      >
        <Bell className="w-5 h-5" />
        {unreadCount > 0 && (
          <span
            data-testid="notifications-badge"
            className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-primary text-white text-[10px] font-bold flex items-center justify-center"
          >
            {unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div
          data-testid="notifications-menu"
          className="absolute right-0 mt-2 w-80 bg-card border border-border rounded-xl shadow-2xl overflow-hidden z-50"
        >
          <div className="flex items-center justify-between px-4 py-3 border-b border-border">
            <h4 className="text-sm font-bold">Notifications</h4>
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={markAllRead}
                data-testid="button-mark-all-read"
                className="text-[11px] text-primary hover:underline flex items-center gap-1"
              >
                <Check className="w-3 h-3" /> Mark all read
              </button>
            )}
          </div>

          <ul className="max-h-96 overflow-y-auto divide-y divide-border">
            {items.map((n) => {
              const { Icon, tint, bg } = ICONS[n.kind];
              return (
                <li key={n.id}>
                  <button
                    type="button"
                    onClick={() => markRead(n.id)}
                    data-testid={`notification-${n.id}`}
                    className={`w-full text-left flex gap-3 px-4 py-3 hover:bg-accent/60 transition-colors ${
                      n.unread ? "bg-primary/[0.04]" : ""
                    }`}
                  >
                    <span
                      className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 ${bg}`}
                    >
                      <Icon className={`w-4 h-4 ${tint}`} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-start gap-2">
                        <span className="text-xs font-semibold leading-snug flex-1">
                          {n.title}
                        </span>
                        {n.unread && (
                          <span className="mt-1 w-1.5 h-1.5 rounded-full bg-primary shrink-0" />
                        )}
                      </span>
                      <span className="block text-[11px] text-muted-foreground mt-0.5 leading-snug">
                        {n.detail}
                      </span>
                      <span className="block text-[10px] text-muted-foreground/70 mt-1">
                        {n.time}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>

          <div className="px-4 py-2.5 border-t border-border text-center">
            <button
              type="button"
              className="text-[11px] text-muted-foreground hover:text-foreground"
            >
              View all activity
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export default NotificationsMenu;
