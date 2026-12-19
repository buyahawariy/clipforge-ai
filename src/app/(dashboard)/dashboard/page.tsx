import Link from "next/link";
import { ArrowRight, Coins, Download, FileVideo, Sparkles, Wand2 } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { StatusBadge } from "@/components/layout/status-badge";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getServerSetupStatus } from "@/lib/config";
import { DEMO_ANIMATIONS, DEMO_CLIPS, DEMO_EXPORTS, DEMO_PROJECTS } from "@/lib/demo-data";
import { formatDuration, formatRelativeDate } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const setup = getServerSetupStatus();
  const demoMode = !setup.supabaseConfigured;

  let projectCount = DEMO_PROJECTS.length;
  let clipCount = DEMO_CLIPS.length;
  let exportCount = DEMO_EXPORTS.length;
  let animationCount = DEMO_ANIMATIONS.length;
  let creditBalance = 46;
  let recentClips = DEMO_CLIPS;
  let recentExports = DEMO_EXPORTS;

  if (!demoMode) {
    const supabase = await createSupabaseServerClient();
    const {
      data: { user },
    } = await supabase!.auth.getUser();
    if (user) {
      const [pRes, cRes, eRes, aRes, profRes, latestClips, latestExports] = await Promise.all([
        supabase!.from("projects").select("id", { count: "exact", head: true }),
        supabase!.from("clips").select("id", { count: "exact", head: true }),
        supabase!.from("export_jobs").select("id", { count: "exact", head: true }),
        supabase!.from("animation_jobs").select("id", { count: "exact", head: true }),
        supabase!.from("profiles").select("credit_balance").eq("id", user.id).single(),
        supabase!.from("clips").select("*").order("created_at", { ascending: false }).limit(4),
        supabase!
          .from("export_jobs")
          .select("*, clips(title)")
          .order("created_at", { ascending: false })
          .limit(4),
      ]);
      projectCount = pRes.count ?? 0;
      clipCount = cRes.count ?? 0;
      exportCount = eRes.count ?? 0;
      animationCount = aRes.count ?? 0;
      creditBalance = profRes.data?.credit_balance ?? 0;
      recentClips = latestClips.data ?? [];
      recentExports = (latestExports.data ?? []).map((r) => ({
        ...r,
        clip_title: (r.clips as { title?: string } | null)?.title ?? null,
      }));
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight">Studio Dashboard</h1>
            {demoMode && <Badge variant="warning">DEMO DATA</Badge>}
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            Upload long-form videos, find viral clips with real timestamps, export captions, and animate reels.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href="/projects">
            <Button>
              Upload Video
              <ArrowRight className="h-4 w-4" />
            </Button>
          </Link>
          <Link href="/animation">
            <Button variant="outline">
              <Wand2 className="h-4 w-4" />
              Animate Clip
            </Button>
          </Link>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard icon={<FileVideo className="h-4 w-4 text-violet-400" />} label="Projects" value={projectCount} href="/projects" />
        <StatCard icon={<Sparkles className="h-4 w-4 text-fuchsia-400" />} label="AI Clips Found" value={clipCount} href="/clip-finder" />
        <StatCard icon={<Download className="h-4 w-4 text-emerald-400" />} label="Exports" value={exportCount} href="/exports" />
        <StatCard icon={<Coins className="h-4 w-4 text-amber-400" />} label="Credits Left" value={creditBalance} href="/credits" />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader className="flex-row items-center justify-between space-y-0 pb-3">
            <div>
              <CardTitle>Recent AI Clips</CardTitle>
              <CardDescription>Top moments anchored to real transcript segments.</CardDescription>
            </div>
            <Link href="/clip-finder" className="text-xs font-medium text-primary hover:underline">
              View all →
            </Link>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {recentClips.length === 0 ? (
              <p className="text-xs text-muted-foreground">No clips yet. Upload a video and run AI Clip Finder.</p>
            ) : (
              recentClips.map((c) => (
                <div
                  key={c.id}
                  className="flex items-center justify-between gap-3 rounded-lg border border-border bg-background/50 p-3"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">{c.title}</p>
                    <p className="text-xs text-muted-foreground">
                      Score {c.viral_score}/100 · {formatDuration(c.end_seconds - c.start_seconds)} · {c.aspect_ratio}
                    </p>
                  </div>
                  <StatusBadge status={c.status} />
                </div>
              ))
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex-row items-center justify-between space-y-0 pb-3">
            <div>
              <CardTitle>Recent Exports &amp; Animations</CardTitle>
              <CardDescription>
                {animationCount} animation job(s) · rendered by Python worker &amp; Luma API.
              </CardDescription>
            </div>
            <Link href="/exports" className="text-xs font-medium text-primary hover:underline">
              History →
            </Link>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {recentExports.length === 0 ? (
              <p className="text-xs text-muted-foreground">No exports queued yet.</p>
            ) : (
              recentExports.map((e) => (
                <div
                  key={e.id}
                  className="flex items-center justify-between gap-3 rounded-lg border border-border bg-background/50 p-3"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">
                      {e.clip_title ?? `${e.export_type.toUpperCase()} export (${e.aspect_ratio})`}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {e.aspect_ratio} · {formatRelativeDate(e.created_at)}
                    </p>
                  </div>
                  <StatusBadge status={e.status} />
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function StatCard({
  icon,
  label,
  value,
  href,
}: {
  icon: React.ReactNode;
  label: string;
  value: number;
  href: string;
}) {
  return (
    <Link href={href}>
      <Card className="transition hover:border-primary/50">
        <CardContent className="flex items-center justify-between p-5">
          <div>
            <p className="text-xs text-muted-foreground">{label}</p>
            <p className="mt-1 text-3xl font-bold tabular-nums">{value}</p>
          </div>
          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-secondary">
            {icon}
          </div>
        </CardContent>
      </Card>
    </Link>
  );
}
