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
                Masuk
              </Button>
            </Link>
            <Link href="/signup">
              <Button size="sm">
                Daftar Gratis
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
              ? "Supabase Terhubung · Siap Digunakan"
              : "Mode Pratinjau Setup · Tanpa Hasil Palsu"}
          </Badge>
          <h1 className="text-4xl font-extrabold tracking-tight sm:text-6xl">
            Ubah Video Panjang Jadi{" "}
            <span className="bg-gradient-to-r from-violet-400 via-fuchsia-400 to-cyan-400 bg-clip-text text-transparent">
              Klip Viral &amp; Animasi
            </span>{" "}
            Secara Otomatis
          </h1>
          <p className="mt-5 text-base text-muted-foreground sm:text-lg">
            Transkripsi akurat per kata dengan{" "}
            <code className="rounded bg-secondary px-1.5 py-0.5 text-sm">faster-whisper</code>,
            pemilihan momen viral oleh AI tanpa memotong tengah kalimat, ekspor 9:16 dengan
            subtitle tertanam, Studio Subtitle, hingga Video-to-Animation dengan Luma Modify Video.
          </p>
          <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
            <Link href="/dashboard">
              <Button size="lg">
                Buka Dashboard
                <ArrowRight className="h-4 w-4" />
              </Button>
            </Link>
            <Link href="/animation">
              <Button size="lg" variant="outline">
                <Wand2 className="h-4 w-4" />
                Studio Video-to-Animation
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
                Memilih 5–10 klip terbaik langsung dari timestamp transkrip asli. Tidak pernah
                mengarang waktu atau memotong di tengah kalimat.
              </CardDescription>
            </CardHeader>
          </Card>
          <Card>
            <CardHeader>
              <Captions className="mb-2 h-5 w-5 text-fuchsia-400" />
              <CardTitle>Studio Subtitle &amp; Ekspor</CardTitle>
              <CardDescription>
                Edit teks &amp; waktu, pisahkan atau gabungkan baris, unduh file SRT, atau render
                MP4 rasio 9:16 / 1:1 / 16:9 dengan gaya subtitle dan watermark melalui worker Python.
              </CardDescription>
            </CardHeader>
          </Card>
          <Card>
            <CardHeader>
              <Wand2 className="mb-2 h-5 w-5 text-cyan-400" />
              <CardTitle>Video-to-Animation</CardTitle>
              <CardDescription>
                Integrasi Luma Modify Video (<code>ray-2</code> maks 10 dtk,{" "}
                <code>ray-flash-2</code> maks 15 dtk, batas 100 MB), 8 preset gaya animasi,
                persetujuan pengguna sebelum kirim, serta perbandingan sebelum/sesudah.
              </CardDescription>
            </CardHeader>
          </Card>
          <Card>
            <CardHeader>
              <Cpu className="mb-2 h-5 w-5 text-emerald-400" />
              <CardTitle>Worker Python Terpisah</CardTitle>
              <CardDescription>
                FFmpeg dan faster-whisper berjalan khusus di worker Python mandiri — bukan di dalam
                serverless function Cloudflare atau Vercel.
              </CardDescription>
            </CardHeader>
          </Card>
          <Card>
            <CardHeader>
              <ShieldCheck className="mb-2 h-5 w-5 text-amber-400" />
              <CardTitle>Buku Besar Kredit Aman</CardTitle>
              <CardDescription>
                Pemotongan kredit idempoten (tidak pernah menagih dua kali untuk satu job) dengan
                opsi pengembalian otomatis saat gagal dan tarif yang bisa diatur admin.
              </CardDescription>
            </CardHeader>
          </Card>
          <Card>
            <CardHeader>
              <CheckCircle2 className="mb-2 h-5 w-5 text-sky-400" />
              <CardTitle>Siap Cloudflare + Supabase</CardTitle>
              <CardDescription>
                Dibangun dengan Next.js App Router di Cloudflare Workers (OpenNext), didukung
                Supabase Auth, Postgres RLS, dan unggah resumable TUS.
              </CardDescription>
            </CardHeader>
          </Card>
        </div>

        <Card className="mt-12 border-border/80 bg-card/50">
          <CardContent className="flex flex-col items-start justify-between gap-4 p-6 sm:flex-row sm:items-center">
            <div>
              <h2 className="text-base font-semibold">Status Koneksi Layanan</h2>
              <p className="mt-1 text-xs text-muted-foreground">
                Cek koneksi asli sebelum menjalankan proses AI. Atur variabel yang belum terisi
                di <code>.env.local</code> atau Cloudflare Secrets.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Badge variant={setup.supabaseConfigured ? "success" : "warning"}>
                Supabase: {setup.supabaseConfigured ? "Terhubung" : "Belum diatur"}
              </Badge>
              <Badge variant={setup.llmConfigured ? "success" : "warning"}>
                LLM: {setup.llmConfigured ? setup.llmProvider : "Belum diatur"}
              </Badge>
              <Badge variant={setup.lumaConfigured ? "success" : "warning"}>
                Luma: {setup.lumaConfigured ? "Terhubung" : "Belum diatur"}
              </Badge>
            </div>
          </CardContent>
        </Card>
      </main>
    </div>
  );
}
