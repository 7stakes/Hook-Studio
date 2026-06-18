import { Link, useLocation } from "wouter";
import { Bell, HelpCircle } from "lucide-react";

const TABS: Array<{ label: string; href: string }> = [
  { label: "Studio", href: "/" },
  { label: "Explore", href: "#" },
  { label: "Trends", href: "/trends" },
  { label: "Projects", href: "#" },
  { label: "My Library", href: "#" },
];

export function TopNav() {
  const [location] = useLocation();

  return (
    <header className="h-16 border-b border-border flex items-center justify-between px-8 sticky top-0 bg-background/80 backdrop-blur-md z-20">
      <nav className="flex items-center gap-8">
        {TABS.map((t) => {
          if (t.href === "#") {
            return (
              <button
                key={t.label}
                type="button"
                className="text-sm font-medium text-muted-foreground hover:text-foreground"
              >
                {t.label}
              </button>
            );
          }
          const normalized = location.replace(/\/$/, "") || "/";
          const active = normalized === t.href;
          return (
            <Link
              key={t.label}
              href={t.href}
              aria-current={active ? "page" : undefined}
              className={
                active
                  ? "text-sm font-medium text-primary border-b-2 border-primary h-16 flex items-center"
                  : "text-sm font-medium text-muted-foreground hover:text-foreground"
              }
            >
              {t.label}
            </Link>
          );
        })}
      </nav>
      <div className="flex items-center gap-4">
        <button className="px-4 py-1.5 rounded-md bg-gradient-accent text-white text-xs font-bold">
          Upgrade to Pro
        </button>
        <HelpCircle className="w-5 h-5 text-muted-foreground hover:text-foreground cursor-pointer" />
        <Bell className="w-5 h-5 text-muted-foreground hover:text-foreground cursor-pointer" />
        <div className="w-8 h-8 rounded-full bg-accent border border-border"></div>
      </div>
    </header>
  );
}

export default TopNav;
