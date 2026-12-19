"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  FileVideo,
  Sparkles,
  Wand2,
  Captions,
  Download,
  Coins,
  Settings,
  Scissors,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";

const NAV_ITEMS = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/projects", label: "My Projects", icon: FileVideo },
  { href: "/clip-finder", label: "AI Clip Finder", icon: Sparkles },
  { href: "/animation", label: "Video Animation", icon: Wand2 },
  { href: "/subtitles", label: "Subtitle Studio", icon: Captions },
  { href: "/exports", label: "Export History", icon: Download },
  { href: "/credits", label: "Credits & Usage", icon: Coins },
  { href: "/settings", label: "Settings", icon: Settings },
];

export function Sidebar({
  creditBalance,
  demoMode,
}: {
  creditBalance: number;
  demoMode: boolean;
}) {
  const pathname = usePathname();

  return (
    <aside className="hidden w-64 shrink-0 flex-col border-r border-border bg-card/60 md:flex">
      <div className="flex h-16 items-center gap-2.5 border-b border-border px-5">
        <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-violet-500 to-fuchsia-500 text-white shadow">
          <Scissors className="h-4 w-4" />
        </div>
        <div className="flex flex-col">
          <span className="text-sm font-bold tracking-tight">CLIPFORGE AI</span>
          <span className="text-[10px] uppercase tracking-wider text-muted-foreground">
            Clip &amp; Animate Studio
          </span>
        </div>
      </div>

      <nav className="flex-1 space-y-1 p-3">
        {NAV_ITEMS.map(({ href, label, icon: Icon }) => {
          const active = pathname === href || pathname.startsWith(`${href}/`);
          return (
            <Link
              key={href}
              href={href}
              className={cn(
                "flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
                active
                  ? "bg-primary/15 text-foreground shadow-sm ring-1 ring-primary/30"
                  : "text-muted-foreground hover:bg-secondary/70 hover:text-foreground"
              )}
            >
              <Icon className={cn("h-4 w-4", active && "text-primary")} />
              <span>{label}</span>
            </Link>
          );
        })}
      </nav>

      <div className="border-t border-border p-4">
        <div className="rounded-lg border border-border bg-background/60 p-3">
          <div className="flex items-center justify-between">
            <span className="text-xs text-muted-foreground">Credits Balance</span>
            {demoMode && <Badge variant="warning">DEMO</Badge>}
          </div>
          <div className="mt-1 flex items-baseline gap-1.5">
            <span className="text-2xl font-bold tabular-nums">{creditBalance}</span>
            <span className="text-xs text-muted-foreground">credits</span>
          </div>
          <Link
            href="/credits"
            className="mt-2 inline-block text-xs font-medium text-primary hover:underline"
          >
            View ledger &amp; costs →
          </Link>
        </div>
      </div>
    </aside>
  );
}
