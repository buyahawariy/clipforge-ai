"use client";

import { useState } from "react";
import { Loader2, Download, Scissors, CheckCircle2, AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, Label, Select, Textarea } from "@/components/ui/input";
import { Alert, Modal, Switch } from "@/components/ui/primitives";
import type { AspectRatio, Clip, CropMode, SubtitleStyle, WatermarkPosition } from "@/lib/types";
import { formatDuration } from "@/lib/utils";

const SUBTITLE_PRESETS: Array<{ key: SubtitleStyle["preset"]; label: string; highlight: string }> = [
  { key: "bold-pop", label: "Bold Pop (White / Yellow)", highlight: "#FACC15" },
  { key: "hormozi-yellow", label: "Hormozi Punch (Gold)", highlight: "#F59E0B" },
  { key: "neon-glow", label: "Neon Cyan Glow", highlight: "#22D3EE" },
  { key: "clean-minimal", label: "Clean Minimal", highlight: "#FFFFFF" },
  { key: "cinema-box", label: "Cinema Subtitle Box", highlight: "#E2E8F0" },
];

export function ClipEditorModal({
  clip,
  open,
  onClose,
  demoMode,
  exportCreditCost,
  onUpdated,
}: {
  clip: Clip | null;
  open: boolean;
  onClose: () => void;
  demoMode: boolean;
  exportCreditCost: number;
  onUpdated: (clip: Clip) => void;
}) {
  const [title, setTitle] = useState(clip?.title ?? "");
  const [startSec, setStartSec] = useState(clip?.start_seconds ?? 0);
  const [endSec, setEndSec] = useState(clip?.end_seconds ?? 15);
  const [aspectRatio, setAspectRatio] = useState<AspectRatio>(clip?.aspect_ratio ?? "9:16");
  const [cropMode, setCropMode] = useState<CropMode>(clip?.crop_mode ?? "auto_face");
  const [cropX, setCropX] = useState(clip?.crop_x ?? 0.5);
  const [burnSubtitles, setBurnSubtitles] = useState(clip?.burn_subtitles ?? true);
  const [preset, setPreset] = useState<SubtitleStyle["preset"]>(
    clip?.subtitle_style?.preset ?? "bold-pop"
  );
  const [watermarkEnabled, setWatermarkEnabled] = useState(clip?.watermark_enabled ?? false);
  const [watermarkText, setWatermarkText] = useState(clip?.watermark_text ?? "@clipforge");
  const [watermarkPosition, setWatermarkPosition] = useState<WatermarkPosition>(
    clip?.watermark_position ?? "top_right"
  );
  const [caption, setCaption] = useState(clip?.caption ?? "");
  const [saving, setSaving] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [message, setMessage] = useState<{ type: "success" | "error"; text: string } | null>(null);

  if (!clip) return null;

  const duration = Math.max(0, endSec - startSec);
  const previewAspect =
    aspectRatio === "9:16" ? "aspect-[9/16] max-w-[200px]" : aspectRatio === "1:1" ? "aspect-square max-w-[240px]" : "aspect-video max-w-[320px]";

  async function handleSave() {
    if (!clip) return;
    setMessage(null);
    if (endSec <= startSec) {
      setMessage({ type: "error", text: "End time must be greater than start time." });
      return;
    }

    const chosenPreset = SUBTITLE_PRESETS.find((p) => p.key === preset) ?? SUBTITLE_PRESETS[0];
    const subtitleStyle: SubtitleStyle = {
      ...clip.subtitle_style,
      preset,
      highlightColor: chosenPreset.highlight,
    };

    if (demoMode) {
      onUpdated({
        ...clip,
        title,
        start_seconds: startSec,
        end_seconds: endSec,
        aspect_ratio: aspectRatio,
        crop_mode: cropMode,
        crop_x: cropX,
        burn_subtitles: burnSubtitles,
        subtitle_style: subtitleStyle,
        watermark_enabled: watermarkEnabled,
        watermark_text: watermarkText,
        watermark_position: watermarkPosition,
        caption,
      });
      setMessage({
        type: "success",
        text: "Updated locally in demo preview. Connect Supabase to persist edits.",
      });
      return;
    }

    setSaving(true);
    try {
      const res = await fetch(`/api/clips/${clip.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          start_seconds: startSec,
          end_seconds: endSec,
          aspect_ratio: aspectRatio,
          crop_mode: cropMode,
          crop_x: cropX,
          burn_subtitles: burnSubtitles,
          subtitle_style: subtitleStyle,
          watermark_enabled: watermarkEnabled,
          watermark_text: watermarkText,
          watermark_position: watermarkPosition,
          caption,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Failed to save clip settings.");
      onUpdated(json.clip);
      setMessage({ type: "success", text: "Clip settings saved." });
    } catch (err) {
      setMessage({ type: "error", text: err instanceof Error ? err.message : "Save failed." });
    } finally {
      setSaving(false);
    }
  }

  async function handleExport() {
    if (!clip) return;
    setMessage(null);
    if (demoMode) {
      setMessage({
        type: "error",
        text: "Demo mode: real MP4 exports require Supabase Storage + the standalone Python FFmpeg worker.",
      });
      return;
    }
    if (endSec <= startSec) {
      setMessage({ type: "error", text: "End time must be greater than start time." });
      return;
    }

    setExporting(true);
    try {
      const chosenPreset = SUBTITLE_PRESETS.find((p) => p.key === preset) ?? SUBTITLE_PRESETS[0];
      const res = await fetch("/api/exports", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          clipId: clip.id,
          aspectRatio,
          cropMode,
          cropX,
          cropY: clip.crop_y ?? 0.5,
          startSeconds: startSec,
          endSeconds: endSec,
          burnSubtitles,
          subtitleStyle: { ...clip.subtitle_style, preset, highlightColor: chosenPreset.highlight },
          watermarkEnabled,
          watermarkText,
          watermarkPosition,
          requestId: `${Date.now()}`,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Failed to queue MP4 export.");
      setMessage({
        type: "success",
        text: "MP4 export queued! The Python worker will render it with FFmpeg and place it in Export History.",
      });
    } catch (err) {
      setMessage({ type: "error", text: err instanceof Error ? err.message : "Export failed." });
    } finally {
      setExporting(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Clip Editor &amp; MP4 Export"
      description="Trim exact timestamps, pick framing & burned-in captions, then queue rendering on the Python worker."
      maxWidthClass="max-w-4xl"
    >
      <div className="grid gap-6 md:grid-cols-[260px_1fr]">
        {/* Visual Frame Preview */}
        <div className="flex flex-col items-center gap-3 rounded-xl border border-border bg-background/60 p-4">
          <div
            className={`relative flex w-full items-center justify-center overflow-hidden rounded-lg border border-primary/40 bg-gradient-to-br from-slate-900 via-violet-950/60 to-slate-900 ${previewAspect}`}
          >
            <div
              className="absolute inset-y-0 w-1 bg-primary/50"
              style={{ left: `${Math.round(cropX * 100)}%` }}
              title="Horizontal crop focus"
            />
            {watermarkEnabled && watermarkText && (
              <span
                className={`absolute rounded bg-black/50 px-2 py-0.5 text-[10px] text-white/90 ${
                  watermarkPosition === "top_left"
                    ? "left-2 top-2"
                    : watermarkPosition === "top_right"
                      ? "right-2 top-2"
                      : watermarkPosition === "bottom_left"
                        ? "bottom-2 left-2"
                        : "bottom-2 right-2"
                }`}
              >
                {watermarkText}
              </span>
            )}
            <Scissors className="h-7 w-7 text-white/20" />
            {burnSubtitles && (
              <div className="absolute inset-x-3 bottom-4 rounded bg-black/60 px-2 py-1 text-center">
                <span
                  className="text-[11px] font-extrabold uppercase tracking-wide"
                  style={{
                    color:
                      SUBTITLE_PRESETS.find((p) => p.key === preset)?.highlight ?? "#FACC15",
                  }}
                >
                  SAMPLE CAPTION
                </span>
              </div>
            )}
          </div>
          <div className="text-center text-xs text-muted-foreground">
            <p className="font-medium text-foreground">
              {aspectRatio} · {formatDuration(duration)}
            </p>
            <p>Crop: {cropMode.replace("_", " ")}</p>
          </div>
        </div>

        {/* Editor Controls */}
        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label>Clip Title</Label>
            <Input value={title} onChange={(e) => setTitle(e.target.value)} />
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div className="space-y-1.5">
              <Label>Start (s)</Label>
              <Input
                type="number"
                step="0.1"
                min={0}
                value={startSec}
                onChange={(e) => setStartSec(Number(e.target.value))}
              />
            </div>
            <div className="space-y-1.5">
              <Label>End (s)</Label>
              <Input
                type="number"
                step="0.1"
                min={0.1}
                value={endSec}
                onChange={(e) => setEndSec(Number(e.target.value))}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Aspect Ratio</Label>
              <Select value={aspectRatio} onChange={(e) => setAspectRatio(e.target.value as AspectRatio)}>
                <option value="9:16">9:16 (Reels/Shorts)</option>
                <option value="1:1">1:1 (Square)</option>
                <option value="16:9">16:9 (Landscape)</option>
              </Select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label>Framing / Crop Mode</Label>
              <Select value={cropMode} onChange={(e) => setCropMode(e.target.value as CropMode)}>
                <option value="auto_face">Auto Face Track (MediaPipe)</option>
                <option value="center">Center Crop</option>
                <option value="left">Left Subject</option>
                <option value="right">Right Subject</option>
                <option value="manual">Manual Position</option>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Horizontal Position ({Math.round(cropX * 100)}%)</Label>
              <input
                type="range"
                min={0}
                max={1}
                step={0.01}
                value={cropX}
                onChange={(e) => setCropX(Number(e.target.value))}
                className="mt-2 w-full accent-violet-500"
              />
            </div>
          </div>

          <div className="rounded-lg border border-border bg-background/40 p-3 space-y-3">
            <div className="flex items-center justify-between">
              <Label className="text-foreground">Burned-in Subtitles</Label>
              <Switch checked={burnSubtitles} onCheckedChange={setBurnSubtitles} />
            </div>
            {burnSubtitles && (
              <Select
                value={preset}
                onChange={(e) => setPreset(e.target.value as SubtitleStyle["preset"])}
              >
                {SUBTITLE_PRESETS.map((p) => (
                  <option key={p.key} value={p.key}>
                    {p.label}
                  </option>
                ))}
              </Select>
            )}
          </div>

          <div className="rounded-lg border border-border bg-background/40 p-3 space-y-3">
            <div className="flex items-center justify-between">
              <Label className="text-foreground">Optional Watermark</Label>
              <Switch checked={watermarkEnabled} onCheckedChange={setWatermarkEnabled} />
            </div>
            {watermarkEnabled && (
              <div className="grid grid-cols-2 gap-3">
                <Input
                  placeholder="@yourhandle"
                  value={watermarkText}
                  onChange={(e) => setWatermarkText(e.target.value)}
                />
                <Select
                  value={watermarkPosition}
                  onChange={(e) => setWatermarkPosition(e.target.value as WatermarkPosition)}
                >
                  <option value="top_right">Top Right</option>
                  <option value="top_left">Top Left</option>
                  <option value="bottom_right">Bottom Right</option>
                  <option value="bottom_left">Bottom Left</option>
                </Select>
              </div>
            )}
          </div>

          <div className="space-y-1.5">
            <Label>Social Caption</Label>
            <Textarea value={caption} onChange={(e) => setCaption(e.target.value)} rows={2} />
          </div>

          {message && (
            <Alert variant={message.type === "error" ? "destructive" : "success"}>
              {message.type === "error" ? (
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              ) : (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
              )}
              <span className="text-xs">{message.text}</span>
            </Alert>
          )}

          <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
            <Button variant="outline" onClick={handleSave} disabled={saving || exporting}>
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              Save Changes
            </Button>
            <Button onClick={handleExport} disabled={exporting || saving}>
              {exporting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Download className="h-4 w-4" />
              )}
              Export MP4 ({exportCreditCost} cr)
            </Button>
          </div>
        </div>
      </div>
    </Modal>
  );
}
