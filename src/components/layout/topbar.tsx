"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { AlertTriangle, Coins, LogOut, Menu, Scissors, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import type { AppSetupStatus } from "@/lib/config";

const MOBILE_LINKS = [
  { href: "/dashboard", label: "Dashboard" },
  { href: "/projects", label: "My Projects" },
  { href: "/clip-finder", label: "AI Clip Finder" },
  { href: "/animation", label: "Video Animation" },
  { href: "/subtitles", label: "Subtitle Studio" },
  { href: "/exports", label: "Export History" },
  { href: "/credits", label: "Credits & Usage" },
  { href: "/settings", label: "Settings" },
];

export function Topbar({
  userEmail,
  creditBalance,
  setupStatus,
}: {
  userEmail: string | null;
  creditBalance: number;
  setupStatus: AppSetupStatus;
}) {
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const demoMode = !setupStatus.supabaseConfigured || !userEmail;

  async function handleSignOut() {
    setSigningOut(true);
    try {
      const client = createSupabaseBrowserClient();
      if (client) {
        await client.auth.signOut();
      }
      router.push("/login");
      router.refresh();
    } finally {
      setSigningOut(false);
    }
  }

  return (
    <>
      <header className="flex h-16 shrink-0 items-center justify-between border-b border-border bg-card/40 px-4 md:px-6">
        <div className="flex items-center gap-3">
          <button
            type="button"
            className="rounded-md p-2 text-muted-foreground hover:bg-secondary md:hidden"
            onClick={() => setMobileOpen((v) => !v)}
            aria-label="Toggle navigation"
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
          <div className="flex items-center gap-2 md:hidden">
            <Scissors className="h-4 w-4 text-primary" />
            <span className="text-sm font-bold">CLIPFORGE AI</span>
          </div>
          {demoMode && (
            <Badge variant="warning" className="hidden sm:inline-flex">
              <AlertTriangle className="h-3 w-3" />
              DEMO PREVIEW — Connect Supabase &amp; API Keys
            </Badge>
          )}
        </div>

        <div className="flex items-center gap-3">
          <Link
            href="/credits"
            className="inline-flex items-center gap-1.5 rounded-full border border-border bg-background/60 px-3 py-1 text-xs font-medium hover:bg-secondary"
          >
            <Coins className="h-3.5 w-3.5 text-amber-400" />
            <span className="tabular-nums">{creditBalance}</span>
          </Link>

          {userEmail ? (
            <div className="flex items-center gap-2">
              <span className="hidden text-xs text-muted-foreground sm:inline">{userEmail}</span>
              <Button variant="ghost" size="sm" onClick={handleSignOut} disabled={signingOut}>
                <LogOut className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Sign out</span>
              </Button>
            </div>
          ) : (
            <Link href="/login">
              <Button size="sm" variant="outline">
                Sign in
              </Button>
            </Link>
          )}
        </div>
      </header>

      {mobileOpen && (
        <nav className="border-b border-border bg-card p-3 md:hidden">
          <div className="grid grid-cols-2 gap-1">
            {MOBILE_LINKS.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMobileOpen(false)}
                className="rounded-md px-3 py-2 text-sm text-muted-foreground hover:bg-secondary hover:text-foreground"
              >
                {item.label}
              </Link>
            ))}
          </div>
        </nav>
      )}
    </>
  );
}
