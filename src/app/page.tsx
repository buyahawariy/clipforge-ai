import Link from "next/link";
import {
  ArrowRight,
  Captions,
  CheckCircle2,
  Cpu,
  Scissors,
  ShieldCheck,
  Sparkles,
  Wand2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { getServerSetupStatus } from "@/lib/config";

export const dynamic = "force-dynamic";

export default function LandingPage() {
  const setup = getServerSetupStatus();

  return (
    <div className="min-h-screen bg-background studio-grid">
      <header className="border-b border-border/70 bg-background/80 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
          <Link href="/" className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-violet-500 to-fuchsia-500 text-white">
              <Scissors className="h-4 w-4" />
            </div>
            <span className="font-bold tracking-tight">CLIPFORGE AI</span>
          </Link>
          <div className="flex items-center gap-3">
            <Link href="/login">
              <Button variant="ghost" size="sm">
                Sign in
              </Button>
            </Link>
            <Link href="/dashboard">
              <Button size="sm">
                Open Studio
                <ArrowRight className="h-3.5 w-3.5" />
              </Button>
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-24">
        <div className="mx-auto max-w-3xl text-center">
          <Badge variant={setup.supabaseConfigured ? "success" : "warning"} className="mb-5">
            {setup.supabaseConfigured
              ? "Supabase Connected · Production Ready"
              : "Setup Preview Mode · No Fake Success"}
          </Badge>
          <h1 className="text-4xl font-extrabold tracking-tight sm:text-6xl">
            Forge Viral Clips &amp;{" "}
            <span className="bg-gradient-to-r from-violet-400 via-fuchsia-400 to-cyan-400 bg-clip-text text-transparent">
              Animated Reels
            </span>{" "}
            From Any Video
          </h1>
          <p className="mt-5 text-base text-muted-foreground sm:text-lg">
            Word-level <code className="rounded bg-secondary px-1.5 py-0.5 text-sm">faster-whisper</code>{" "}
            transcription, sentence-safe LLM clip selection, face-tracked 9:16 exports with
            burned-in captions, Subtitle Studio, and Luma Modify Video animation.
          </p>
          <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
            <Link href="/dashboard">
              <Button size="lg">
                Launch Dashboard
                <ArrowRight className="h-4 w-4" />
              </Button>
            </Link>
            <Link href="/animation">
              <Button size="lg" variant="outline">
                <Wand2 className="h-4 w-4" />
                Video-to-Animation Studio
              </Button>
            </Link>
          </div>
        </div>

        <div className="mt-16 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          <Card>
            <CardHeader>
              <Sparkles className="mb-2 h-5 w-5 text-violet-400" />
              <CardTitle>AI Clip Finder</CardTitle>
              <CardDescription>
                Picks 5–10 high-retention clips anchored strictly to real transcript segment
                timestamps. Never invents times or cuts mid-sentence.
              </CardDescription>
            </CardHeader>
          </Card>
          <Card>
            <CardHeader>
              <Captions className="mb-2 h-5 w-5 text-fuchsia-400" />
              <CardTitle>Subtitle Studio &amp; Exports</CardTitle>
              <CardDescription>
                Edit text &amp; timing, split and merge lines, export SRT, or render 9:16 / 1:1 /
                16:9 MP4s with burned-in styles and watermarks via the Python worker.
              </CardDescription>
            </CardHeader>
          </Card>
          <Card>
            <CardHeader>
              <Wand2 className="mb-2 h-5 w-5 text-cyan-400" />
              <CardTitle>Video-to-Animation</CardTitle>
              <CardDescription>
                Luma Modify Video (<code>ray-2</code> max 10s, <code>ray-flash-2</code> max 15s,
                100 MB limit), 8 style presets, explicit user consent, and before/after compare.
              </CardDescription>
            </CardHeader>
          </Card>
          <Card>
            <CardHeader>
              <Cpu className="mb-2 h-5 w-5 text-emerald-400" />
              <CardTitle>Dedicated Python Worker</CardTitle>
              <CardDescription>
                FFmpeg and faster-whisper run strictly inside a standalone polling worker — never
                inside Vercel or Cloudflare serverless functions.
              </CardDescription>
            </CardHeader>
          </Card>
          <Card>
            <CardHeader>
              <ShieldCheck className="mb-2 h-5 w-5 text-amber-400" />
              <CardTitle>Idempotent Credit Ledger</CardTitle>
              <CardDescription>
                Row-locked Postgres RPCs guarantee a job is never double-charged, with configurable
                auto-refund on failure and admin-editable costs.
              </CardDescription>
            </CardHeader>
          </Card>
          <Card>
            <CardHeader>
              <CheckCircle2 className="mb-2 h-5 w-5 text-sky-400" />
              <CardTitle>Cloudflare + Supabase Ready</CardTitle>
              <CardDescription>
                Built for Next.js App Router on Cloudflare Workers via OpenNext, backed by Supabase
                Auth, Postgres RLS, and resumable TUS Storage.
              </CardDescription>
            </CardHeader>
          </Card>
        </div>

        <Card className="mt-12 border-border/80 bg-card/50">
          <CardContent className="flex flex-col items-start justify-between gap-4 p-6 sm:flex-row sm:items-center">
            <div>
              <h2 className="text-base font-semibold">Live Environment Checklist</h2>
              <p className="mt-1 text-xs text-muted-foreground">
                Verify real connections before running AI jobs. Configure missing values in{" "}
                <code>.env.local</code> or Cloudflare Secrets.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Badge variant={setup.supabaseConfigured ? "success" : "warning"}>
                Supabase: {setup.supabaseConfigured ? "Connected" : "Not configured"}
              </Badge>
              <Badge variant={setup.llmConfigured ? "success" : "warning"}>
                LLM: {setup.llmConfigured ? setup.llmProvider : "Not configured"}
              </Badge>
              <Badge variant={setup.lumaConfigured ? "success" : "warning"}>
                Luma: {setup.lumaConfigured ? "Connected" : "Not configured"}
              </Badge>
            </div>
          </CardContent>
        </Card>
      </main>
    </div>
  );
}
