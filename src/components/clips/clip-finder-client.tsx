"use client";

import { useState } from "react";
import { AlertTriangle, CheckCircle2, Edit3, Loader2, Sparkles, Wand2 } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select } from "@/components/ui/input";
import { Alert } from "@/components/ui/primitives";
import { StatusBadge, EmptyState } from "@/components/layout/status-badge";
import { ClipEditorModal } from "./clip-editor-modal";
import type { Clip, VideoAsset } from "@/lib/types";
import { formatDuration, formatTimestampMs } from "@/lib/utils";

export function ClipFinderClient({
  initialVideos,
  initialClips,
  demoMode,
  llmConfigured,
  clipFinderCost,
  exportCreditCost,
}: {
  initialVideos: VideoAsset[];
  initialClips: Clip[];
  demoMode: boolean;
  llmConfigured: boolean;
  clipFinderCost: number;
  exportCreditCost: number;
}) {
  const [selectedVideoId, setSelectedVideoId] = useState(initialVideos[0]?.id ?? "");
  const [clips, setClips] = useState<Clip[]>(initialClips);
  const [activeClip, setActiveClip] = useState<Clip | null>(null);
  const [running, setRunning] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ type: "error" | "success"; text: string } | null>(null);

  const visibleClips = selectedVideoId
    ? clips.filter((c) => c.video_asset_id === selectedVideoId)
    : clips;

  async function handleRunClipFinder() {
    setStatusMsg(null);
    if (demoMode) {
      setStatusMsg({
        type: "error",
        text: "Demo mode: connect Supabase and set GEMINI_API_KEY (or LLM_BASE_URL + LLM_API_KEY) to run real AI clip selection.",
      });
      return;
    }
    if (!llmConfigured) {
      setStatusMsg({
        type: "error",
        text: "LLM API key is missing on the server. Add GEMINI_API_KEY or LLM_API_KEY in Settings / env vars.",
      });
      return;
    }
    if (!selectedVideoId) {
      setStatusMsg({ type: "error", text: "Please select a video asset first." });
      return;
    }

    setRunning(true);
    try {
      const res = await fetch("/api/clips/find", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          videoAssetId: selectedVideoId,
          minClips: 5,
          maxClips: 10,
          requestId: crypto.randomUUID(),
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.message ?? json.error ?? "AI Clip Finder failed.");
      }
      setClips((prev) => [...(json.clips as Clip[]), ...prev]);
      setStatusMsg({
        type: "success",
        text: `Found ${json.clips.length} clips using ${json.provider}/${json.model}, anchored strictly to real transcript segments.`,
      });
    } catch (err) {
      setStatusMsg({ type: "error", text: err instanceof Error ? err.message : "Failed." });
    } finally {
      setRunning(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight">AI Clip Finder</h1>
            {demoMode && <Badge variant="warning">DEMO DATA</Badge>}
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            Selects 5–10 clips strictly from real transcript segment timestamps — never invents
            times or cuts mid-sentence.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Select
            className="w-64"
            value={selectedVideoId}
            onChange={(e) => setSelectedVideoId(e.target.value)}
          >
            {initialVideos.length === 0 && <option value="">No videos uploaded</option>}
            {initialVideos.map((v) => (
              <option key={v.id} value={v.id}>
                {v.original_filename}
              </option>
            ))}
          </Select>
          <Button onClick={handleRunClipFinder} disabled={running || !selectedVideoId}>
            {running ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
            Find Viral Clips ({clipFinderCost} cr)
          </Button>
        </div>
      </div>

      {statusMsg && (
        <Alert variant={statusMsg.type === "error" ? "destructive" : "success"}>
          {statusMsg.type === "error" ? (
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          ) : (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          )}
          <span className="text-xs">{statusMsg.text}</span>
        </Alert>
      )}

      {visibleClips.length === 0 ? (
        <EmptyState
          icon={<Sparkles className="h-5 w-5" />}
          title="No clips generated for this video yet"
          description="Make sure the video has a completed faster-whisper transcript, then run Find Viral Clips."
          action={
            <Link href="/projects">
              <Button variant="outline">Go to My Projects</Button>
            </Link>
          }
        />
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {visibleClips.map((clip) => (
            <Card key={clip.id} className="flex flex-col">
              <CardHeader className="pb-3">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant={clip.viral_score >= 85 ? "success" : "default"}>
                        Score {clip.viral_score}/100
                      </Badge>
                      <Badge variant="outline">
                        {formatTimestampMs(clip.start_seconds)} → {formatTimestampMs(clip.end_seconds)} (
                        {formatDuration(clip.end_seconds - clip.start_seconds)})
                      </Badge>
                      <Badge variant="secondary">{clip.suggested_aspect_ratio}</Badge>
                      <StatusBadge status={clip.status} />
                    </div>
                    <CardTitle className="mt-2.5 text-base leading-snug">{clip.title}</CardTitle>
                  </div>
                </div>
                <CardDescription className="mt-1 text-xs text-violet-300">
                  Hook: &ldquo;{clip.hook}&rdquo;
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-1 flex-col gap-3 text-xs">
                <div className="rounded-lg border border-border bg-background/60 p-3 text-muted-foreground">
                  {clip.excerpt}
                </div>
                <div>
                  <span className="font-semibold text-foreground">Why it works: </span>
                  <span className="text-muted-foreground">{clip.reason}</span>
                </div>
                <div>
                  <span className="font-semibold text-foreground">Caption: </span>
                  <span className="text-muted-foreground">{clip.caption}</span>
                </div>
                <div className="mt-auto flex flex-wrap items-center justify-end gap-2 pt-2">
                  <Link href={`/animation?clipId=${clip.id}`}>
                    <Button variant="ghost" size="sm">
                      <Wand2 className="h-3.5 w-3.5" />
                      Animate
                    </Button>
                  </Link>
                  <Button size="sm" variant="outline" onClick={() => setActiveClip(clip)}>
                    <Edit3 className="h-3.5 w-3.5" />
                    Edit &amp; Export
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <ClipEditorModal
        key={activeClip?.id ?? "none"}
        clip={activeClip}
        open={Boolean(activeClip)}
        onClose={() => setActiveClip(null)}
        demoMode={demoMode}
        exportCreditCost={exportCreditCost}
        onUpdated={(updated) => {
          setClips((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
          setActiveClip(updated);
        }}
      />
    </div>
  );
}
