"use client";

import { useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Loader2,
  Merge,
  Save,
  Scissors,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Select, Textarea } from "@/components/ui/input";
import { Alert } from "@/components/ui/primitives";
import { EmptyState } from "@/components/layout/status-badge";
import { mergeSegments, segmentsToSrt, splitSegment } from "@/lib/srt";
import type { Transcript, TranscriptSegment } from "@/lib/types";

export function SubtitleStudioClient({
  transcripts,
  demoMode,
}: {
  transcripts: Array<Transcript & { filename?: string }>;
  demoMode: boolean;
}) {
  const [selectedVideoId, setSelectedVideoId] = useState(
    transcripts[0]?.video_asset_id ?? ""
  );
  const current = transcripts.find((t) => t.video_asset_id === selectedVideoId) ?? null;

  const [segments, setSegments] = useState<TranscriptSegment[]>(
    current?.segments ?? []
  );
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ type: "success" | "error"; text: string } | null>(null);

  function handleSelectVideo(videoId: string) {
    setSelectedVideoId(videoId);
    const next = transcripts.find((t) => t.video_asset_id === videoId);
    setSegments(next?.segments ?? []);
    setMsg(null);
  }

  function updateSegment(idx: number, patch: Partial<TranscriptSegment>) {
    setSegments((prev) => prev.map((s, i) => (i === idx ? { ...s, ...patch } : s)));
  }

  function handleSplit(idx: number) {
    const [a, b] = splitSegment(segments[idx]);
    setSegments((prev) => [...prev.slice(0, idx), a, b, ...prev.slice(idx + 1)]);
  }

  function handleMergeNext(idx: number) {
    setSegments((prev) => mergeSegments(prev, idx));
  }

  function handleDelete(idx: number) {
    setSegments((prev) => prev.filter((_, i) => i !== idx));
  }

  async function handleSave() {
    setMsg(null);
    if (!selectedVideoId) return;

    for (const s of segments) {
      if (s.end <= s.start) {
        setMsg({
          type: "error",
          text: `Segment "${s.text.slice(0, 24)}..." has end time <= start time.`,
        });
        return;
      }
    }

    if (demoMode) {
      setMsg({
        type: "success",
        text: "Edits applied locally in demo preview. Connect Supabase to persist transcript changes. You can still export the real .srt file right now!",
      });
      return;
    }

    setSaving(true);
    try {
      const res = await fetch(`/api/subtitles/${selectedVideoId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ segments }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Failed to save subtitles.");
      setSegments(json.transcript.segments ?? segments);
      setMsg({ type: "success", text: "Subtitles saved to Supabase." });
    } catch (err) {
      setMsg({ type: "error", text: err instanceof Error ? err.message : "Save failed." });
    } finally {
      setSaving(false);
    }
  }

  function handleExportSrt() {
    const srt = segmentsToSrt(segments);
    const blob = new Blob([srt], { type: "application/x-subrip;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${current?.filename?.replace(/\.[^.]+$/, "") || "clipforge-subtitles"}.srt`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight">Subtitle Studio</h1>
            {demoMode && <Badge variant="warning">DEMO DATA</Badge>}
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            Edit cue text and timing, split and merge lines, save back to Postgres, and export valid SRT files.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Select
            className="w-60"
            value={selectedVideoId}
            onChange={(e) => handleSelectVideo(e.target.value)}
          >
            {transcripts.length === 0 && <option value="">No transcripts available</option>}
            {transcripts.map((t) => (
              <option key={t.video_asset_id} value={t.video_asset_id}>
                {t.filename ?? t.video_asset_id}
              </option>
            ))}
          </Select>
          <Button variant="outline" onClick={handleExportSrt} disabled={segments.length === 0}>
            <Download className="h-4 w-4" />
            Export SRT
          </Button>
          <Button onClick={handleSave} disabled={saving || segments.length === 0}>
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            Save Transcript
          </Button>
        </div>
      </div>

      {msg && (
        <Alert variant={msg.type === "error" ? "destructive" : "success"}>
          {msg.type === "error" ? (
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          ) : (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          )}
          <span className="text-xs">{msg.text}</span>
        </Alert>
      )}

      {segments.length === 0 ? (
        <EmptyState
          icon={<Scissors className="h-5 w-5" />}
          title="No transcript cues to edit"
          description="Upload a video and run faster-whisper transcription via the Python worker to open it here."
        />
      ) : (
        <div className="space-y-3">
          {segments.map((seg, idx) => (
            <Card key={seg.id}>
              <CardHeader className="flex-row items-center justify-between space-y-0 px-4 py-3">
                <CardTitle className="text-xs font-mono text-muted-foreground">
                  Cue #{idx + 1}
                </CardTitle>
                <div className="flex flex-wrap items-center gap-1.5">
                  <Button size="sm" variant="ghost" onClick={() => handleSplit(idx)}>
                    <Scissors className="h-3.5 w-3.5" />
                    Split
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={idx === segments.length - 1}
                    onClick={() => handleMergeNext(idx)}
                  >
                    <Merge className="h-3.5 w-3.5" />
                    Merge next
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => handleDelete(idx)}
                    aria-label="Delete cue"
                  >
                    <Trash2 className="h-3.5 w-3.5 text-rose-400" />
                  </Button>
                </div>
              </CardHeader>
              <CardContent className="grid gap-3 px-4 pb-4 pt-0 sm:grid-cols-[120px_120px_1fr]">
                <div>
                  <label className="mb-1 block text-[11px] text-muted-foreground">Start (s)</label>
                  <Input
                    type="number"
                    step="0.1"
                    min={0}
                    value={seg.start}
                    onChange={(e) => updateSegment(idx, { start: Number(e.target.value) })}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] text-muted-foreground">End (s)</label>
                  <Input
                    type="number"
                    step="0.1"
                    min={0.1}
                    value={seg.end}
                    onChange={(e) => updateSegment(idx, { end: Number(e.target.value) })}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] text-muted-foreground">Caption Text</label>
                  <Textarea
                    rows={2}
                    className="min-h-[40px]"
                    value={seg.text}
                    onChange={(e) => updateSegment(idx, { text: e.target.value })}
                  />
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
