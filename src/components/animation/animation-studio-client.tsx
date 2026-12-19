"use client";

import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Loader2,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  Upload,
  Wand2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Label, Select, Textarea } from "@/components/ui/input";
import { Alert, Modal, Progress } from "@/components/ui/primitives";
import { StatusBadge } from "@/components/layout/status-badge";
import { ANIMATION_STYLE_PRESETS } from "@/lib/providers/animation/presets";
import { estimateAnimationCost } from "@/lib/credits";
import { LUMA_LIMITS, validateAnimationInput } from "@/lib/video-validation";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import type {
  AnimationJob,
  AnimationProviderId,
  Clip,
  CreditCostsConfig,
  VideoAsset,
} from "@/lib/types";
import { formatBytes, formatDuration } from "@/lib/utils";

const LUMA_MODES = [
  { id: "adhere_1", label: "Adhere 1 (Subtle)" },
  { id: "adhere_2", label: "Adhere 2 (Faithful)" },
  { id: "adhere_3", label: "Adhere 3 (Locked Motion)" },
  { id: "flex_1", label: "Flex 1 (Balanced)" },
  { id: "flex_2", label: "Flex 2 (Recommended)" },
  { id: "flex_3", label: "Flex 3 (Expressive)" },
  { id: "reimagine_1", label: "Reimagine 1 (Stylized)" },
  { id: "reimagine_2", label: "Reimagine 2 (Bold)" },
  { id: "reimagine_3", label: "Reimagine 3 (Full Shift)" },
];

export function AnimationStudioClient({
  initialVideos,
  initialClips,
  initialJobs,
  demoMode,
  lumaConfigured,
  runwayConfigured,
  creditCosts,
}: {
  initialVideos: VideoAsset[];
  initialClips: Clip[];
  initialJobs: AnimationJob[];
  demoMode: boolean;
  lumaConfigured: boolean;
  runwayConfigured: boolean;
  creditCosts: CreditCostsConfig;
}) {
  const [jobs, setJobs] = useState<AnimationJob[]>(initialJobs);
  const [selectedSourceKey, setSelectedSourceKey] = useState<string>(
    initialVideos[0] ? `video:${initialVideos[0].id}` : ""
  );
  const [selectedClipIds, setSelectedClipIds] = useState<string[]>(
    initialClips[0] ? [initialClips[0].id] : []
  );

  const [provider, setProvider] = useState<AnimationProviderId>("luma");
  const [model, setModel] = useState("ray-flash-2");
  const [mode, setMode] = useState("flex_2");
  const [presetKey, setPresetKey] = useState("japanese-anime");
  const [prompt, setPrompt] = useState(ANIMATION_STYLE_PRESETS[0].prompt);
  const [firstFramePath, setFirstFramePath] = useState<string | null>(null);
  const [firstFrameName, setFirstFrameName] = useState<string | null>(null);
  const [uploadingFrame, setUploadingFrame] = useState(false);

  const [consentOpen, setConsentOpen] = useState(false);
  const [consentChecked, setConsentChecked] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [compareJobId, setCompareJobId] = useState<string | null>(initialJobs[0]?.id ?? null);
  const [compareView, setCompareView] = useState<"side" | "before" | "after">("side");

  const activeVideo = useMemo(() => {
    const id = selectedSourceKey.replace("video:", "");
    return initialVideos.find((v) => v.id === id) ?? initialVideos[0] ?? null;
  }, [initialVideos, selectedSourceKey]);

  const effectiveDuration = useMemo(() => {
    if (selectedClipIds.length > 0) {
      const firstClip = initialClips.find((c) => c.id === selectedClipIds[0]);
      if (firstClip) return Math.max(1, firstClip.end_seconds - firstClip.start_seconds);
    }
    return activeVideo?.duration_seconds ?? 8;
  }, [selectedClipIds, initialClips, activeVideo]);

  const effectiveSizeBytes = activeVideo?.file_size_bytes ?? 0;

  const limitCheck = useMemo(
    () =>
      validateAnimationInput({
        provider,
        model,
        durationSeconds: effectiveDuration,
        sizeBytes: effectiveSizeBytes || 1,
      }),
    [provider, model, effectiveDuration, effectiveSizeBytes]
  );

  const estimatedCredits = useMemo(() => {
    if (selectedClipIds.length > 1) {
      return selectedClipIds.reduce((sum, cid) => {
        const clip = initialClips.find((c) => c.id === cid);
        const dur = clip ? Math.max(1, clip.end_seconds - clip.start_seconds) : effectiveDuration;
        return sum + estimateAnimationCost(provider, model, dur, creditCosts);
      }, 0);
    }
    return estimateAnimationCost(provider, model, effectiveDuration, creditCosts);
  }, [provider, model, effectiveDuration, selectedClipIds, initialClips, creditCosts]);

  const activeCompareJob = jobs.find((j) => j.id === compareJobId) ?? jobs[0] ?? null;
  const providerReady = provider === "luma" ? lumaConfigured : runwayConfigured;

  // Auto-poll active non-demo jobs every 8s
  useEffect(() => {
    if (demoMode) return;
    const pending = jobs.filter((j) => j.status === "queued" || j.status === "processing");
    if (pending.length === 0) return;

    const timer = setInterval(async () => {
      for (const job of pending) {
        try {
          const res = await fetch(`/api/animation/${job.id}`);
          if (!res.ok) continue;
          const json = await res.json();
          if (json.job) {
            setJobs((prev) => prev.map((x) => (x.id === json.job.id ? { ...x, ...json.job } : x)));
          }
        } catch {
          // Non-blocking poll retry
        }
      }
    }, 8000);

    return () => clearInterval(timer);
  }, [jobs, demoMode]);

  function handlePresetClick(key: string) {
    setPresetKey(key);
    const preset = ANIMATION_STYLE_PRESETS.find((p) => p.key === key);
    if (!preset) return;
    if (preset.prompt) setPrompt(preset.prompt);
    if (provider === "luma") setMode(preset.recommendedMode);
  }

  function toggleBatchClip(clipId: string) {
    setSelectedClipIds((prev) =>
      prev.includes(clipId) ? prev.filter((id) => id !== clipId) : [...prev, clipId]
    );
  }

  async function handleFirstFrameUpload(file: File | null) {
    if (!file) return;
    setError(null);
    if (demoMode) {
      setError("Connect Supabase Storage to upload a first-frame reference image.");
      return;
    }
    const supabase = createSupabaseBrowserClient();
    if (!supabase) return;
    setUploadingFrame(true);
    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) throw new Error("Sign in first.");
      const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
      const path = `${user.id}/refs/${Date.now()}-${safeName}`;
      const { error: upErr } = await supabase.storage
        .from("animation-references")
        .upload(path, file, { contentType: file.type || "image/png", upsert: true });
      if (upErr) throw upErr;
      setFirstFramePath(path);
      setFirstFrameName(file.name);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to upload reference image.");
    } finally {
      setUploadingFrame(false);
    }
  }

  function openConsentGate() {
    setError(null);
    setSuccess(null);
    if (!activeVideo) {
      setError("Upload a video first before submitting an animation job.");
      return;
    }
    if (!prompt.trim()) {
      setError("Please select a style preset or write a custom prompt.");
      return;
    }
    if (!limitCheck.valid) {
      setError(limitCheck.error ?? "Source clip exceeds provider limits.");
      return;
    }
    if (demoMode || !providerReady) {
      setError(
        demoMode
          ? "Demo mode: connect Supabase and set LUMA_API_KEY (or RUNWAY_API_KEY) to send real Video-to-Animation jobs."
          : `${provider.toUpperCase()} API key is not configured on the server. No video was sent and no credits were deducted.`
      );
      return;
    }
    setConsentChecked(false);
    setConsentOpen(true);
  }

  async function confirmAndSubmit() {
    if (!consentChecked || !activeVideo) return;
    setConsentOpen(false);
    setSubmitting(true);
    setError(null);
    setSuccess(null);

    try {
      const targets =
        selectedClipIds.length > 0
          ? selectedClipIds.map((cid) => initialClips.find((c) => c.id === cid)).filter(Boolean)
          : [null];

      const created: AnimationJob[] = [];
      for (const clip of targets) {
        const dur = clip
          ? Math.max(1, clip.end_seconds - clip.start_seconds)
          : effectiveDuration;
        const res = await fetch("/api/animation", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            provider,
            model,
            mode,
            presetKey,
            prompt: prompt.trim(),
            sourceStoragePath: activeVideo.storage_path,
            sourceDurationSeconds: dur,
            sourceSizeBytes: activeVideo.file_size_bytes,
            firstFrameStoragePath: firstFramePath,
            projectId: activeVideo.project_id,
            videoAssetId: activeVideo.id,
            clipId: clip?.id ?? null,
            consentAccepted: true,
            requestId: crypto.randomUUID(),
          }),
        });
        const json = await res.json();
        if (!res.ok) {
          throw new Error(json.message ?? json.error ?? "Animation submit failed.");
        }
        created.push(json.job);
      }

      setJobs((prev) => [...created, ...prev]);
      setCompareJobId(created[0]?.id ?? null);
      setSuccess(
        `Submitted ${created.length} Video-to-Animation job(s) to ${provider.toUpperCase()}. Progress polls automatically.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to submit animation job.");
    } finally {
      setSubmitting(false);
    }
  }

  async function manualPoll(jobId: string) {
    if (demoMode) return;
    const res = await fetch(`/api/animation/${jobId}`);
    if (!res.ok) return;
    const json = await res.json();
    if (json.job) {
      setJobs((prev) => prev.map((j) => (j.id === json.job.id ? { ...j, ...json.job } : j)));
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-end">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight">Video-to-Animation Studio</h1>
            {demoMode && <Badge variant="warning">DEMO DATA</Badge>}
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            Powered by server-side Luma Modify Video (<code>ray-2</code> max 10s,{" "}
            <code>ray-flash-2</code> max 15s, max 100 MB) with Runway{" "}
            <code>video_to_video</code> adapter ready.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Badge variant={lumaConfigured ? "success" : "warning"}>
            Luma: {lumaConfigured ? "Ready" : "LUMA_API_KEY missing"}
          </Badge>
          <Badge variant={runwayConfigured ? "success" : "outline"}>
            Runway: {runwayConfigured ? "Ready" : "Adapter queued"}
          </Badge>
        </div>
      </div>

      {error && (
        <Alert variant="destructive">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span className="text-xs">{error}</span>
        </Alert>
      )}
      {success && (
        <Alert variant="success">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          <span className="text-xs">{success}</span>
        </Alert>
      )}

      {/* Split Layout: Source Preview LEFT, Style Controls RIGHT */}
      <div className="grid gap-6 lg:grid-cols-[1.15fr_1fr]">
        {/* LEFT: Source Preview & Before/After Compare */}
        <div className="space-y-4">
          <Card>
            <CardHeader className="pb-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <CardTitle>Preview &amp; Before / After Comparison</CardTitle>
                <div className="flex gap-1">
                  {(["side", "before", "after"] as const).map((v) => (
                    <Button
                      key={v}
                      size="sm"
                      variant={compareView === v ? "default" : "ghost"}
                      onClick={() => setCompareView(v)}
                    >
                      {v === "side" ? "Side-by-side" : v === "before" ? "Original" : "Animated"}
                    </Button>
                  ))}
                </div>
              </div>
              <CardDescription>
                {activeVideo
                  ? `${activeVideo.original_filename} · ${formatDuration(effectiveDuration)} · ${formatBytes(effectiveSizeBytes)}`
                  : "Upload a video in My Projects to preview."}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div
                className={`grid gap-3 ${
                  compareView === "side" ? "sm:grid-cols-2" : "grid-cols-1"
                }`}
              >
                {(compareView === "side" || compareView === "before") && (
                  <div className="overflow-hidden rounded-lg border border-border bg-black/50">
                    <div className="border-b border-border px-3 py-1.5 text-[11px] font-medium text-muted-foreground">
                      BEFORE — Original Source
                    </div>
                    {activeVideo?.signed_url ? (
                      <video
                        src={activeVideo.signed_url}
                        controls
                        className="aspect-video w-full object-contain"
                      />
                    ) : (
                      <div className="flex aspect-video flex-col items-center justify-center p-4 text-center text-xs text-muted-foreground">
                        <Wand2 className="mb-2 h-6 w-6 opacity-40" />
                        <span>
                          {demoMode
                            ? "Demo preview: connect Supabase Storage to stream real source video."
                            : "Signed source video preview will appear when uploaded."}
                        </span>
                      </div>
                    )}
                  </div>
                )}

                {(compareView === "side" || compareView === "after") && (
                  <div className="overflow-hidden rounded-lg border border-primary/40 bg-black/50">
                    <div className="flex items-center justify-between border-b border-border px-3 py-1.5 text-[11px] font-medium text-violet-300">
                      <span>AFTER — Animated Output</span>
                      {activeCompareJob && <StatusBadge status={activeCompareJob.status} />}
                    </div>
                    {activeCompareJob?.output_url ? (
                      <video
                        src={activeCompareJob.output_url}
                        controls
                        className="aspect-video w-full object-contain"
                      />
                    ) : (
                      <div className="flex aspect-video flex-col items-center justify-center gap-2 p-4 text-center text-xs text-muted-foreground">
                        {activeCompareJob?.status === "processing" ||
                        activeCompareJob?.status === "queued" ? (
                          <>
                            <Loader2 className="h-5 w-5 animate-spin text-primary" />
                            <span>
                              {activeCompareJob.error_message
                                ? activeCompareJob.error_message
                                : `Status: ${activeCompareJob.status} (${activeCompareJob.progress}%)`}
                            </span>
                            <Progress value={activeCompareJob.progress} className="max-w-[180px]" />
                          </>
                        ) : (
                          <>
                            <Sparkles className="h-6 w-6 opacity-40" />
                            <span>
                              {activeCompareJob?.error_message ||
                                "Run a style transfer job to compare the animated MP4 here."}
                            </span>
                          </>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {activeCompareJob?.output_url && (
                <div className="flex justify-end">
                  <a
                    href={activeCompareJob.output_url}
                    download={`clipforge-animated-${activeCompareJob.id}.mp4`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    <Button size="sm">
                      <Download className="h-3.5 w-3.5" />
                      Download Animated MP4
                    </Button>
                  </a>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Job History & Progress */}
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-sm">Animation Jobs</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2.5">
              {jobs.length === 0 ? (
                <p className="text-xs text-muted-foreground">No animation jobs submitted yet.</p>
              ) : (
                jobs.map((job) => (
                  <div
                    key={job.id}
                    onClick={() => setCompareJobId(job.id)}
                    className={`cursor-pointer rounded-lg border p-3 transition ${
                      compareJobId === job.id
                        ? "border-primary/60 bg-primary/5"
                        : "border-border bg-background/50 hover:bg-secondary/40"
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Badge variant="outline" className="uppercase">
                          {job.provider} · {job.model}
                        </Badge>
                        <span className="text-xs font-medium">{job.preset_key}</span>
                        <span className="text-[11px] text-muted-foreground">{job.mode}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <StatusBadge status={job.status} />
                        {!demoMode && (job.status === "queued" || job.status === "processing") && (
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={(e) => {
                              e.stopPropagation();
                              manualPoll(job.id);
                            }}
                          >
                            <RefreshCw className="h-3 w-3" />
                          </Button>
                        )}
                      </div>
                    </div>
                    <Progress value={job.progress} className="mt-2 h-1.5" />
                    {job.error_message && (
                      <p className="mt-1.5 text-[11px] text-amber-300">{job.error_message}</p>
                    )}
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </div>

        {/* RIGHT: Style Controls */}
        <Card>
          <CardHeader className="pb-4">
            <CardTitle>Style &amp; Provider Controls</CardTitle>
            <CardDescription>
              Reuse the same style preset across one or multiple selected clips.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-1.5">
              <Label>Source Video</Label>
              <Select
                value={selectedSourceKey}
                onChange={(e) => setSelectedSourceKey(e.target.value)}
              >
                {initialVideos.map((v) => (
                  <option key={v.id} value={`video:${v.id}`}>
                    {v.original_filename} ({formatDuration(v.duration_seconds)})
                  </option>
                ))}
              </Select>
            </div>

            {initialClips.length > 0 && (
              <div className="space-y-1.5">
                <Label>Apply Style to Multiple Clips (Batch Reuse)</Label>
                <div className="flex max-h-28 flex-wrap gap-1.5 overflow-y-auto rounded-md border border-border bg-background/40 p-2">
                  {initialClips.map((c) => {
                    const selected = selectedClipIds.includes(c.id);
                    return (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => toggleBatchClip(c.id)}
                        className={`rounded-full border px-2.5 py-1 text-[11px] transition ${
                          selected
                            ? "border-primary bg-primary/20 text-foreground"
                            : "border-border text-muted-foreground hover:bg-secondary"
                        }`}
                      >
                        {c.title.slice(0, 26)} ({formatDuration(c.end_seconds - c.start_seconds)})
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Provider</Label>
                <Select
                  value={provider}
                  onChange={(e) => {
                    const next = e.target.value as AnimationProviderId;
                    setProvider(next);
                    if (next === "luma") {
                      setModel("ray-flash-2");
                      setMode("flex_2");
                    } else {
                      setModel("aleph2");
                      setMode("default");
                    }
                  }}
                >
                  <option value="luma">Luma Modify Video (Primary)</option>
                  <option value="runway">Runway video_to_video (Adapter)</option>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Model</Label>
                <Select value={model} onChange={(e) => setModel(e.target.value)}>
                  {provider === "luma" ? (
                    <>
                      <option value="ray-2">ray-2 (max 10s)</option>
                      <option value="ray-flash-2">ray-flash-2 (max 15s)</option>
                    </>
                  ) : (
                    <option value="aleph2">aleph2 (max 30s)</option>
                  )}
                </Select>
              </div>
            </div>

            {provider === "luma" && (
              <div className="space-y-1.5">
                <Label>Modification Mode (Adhere / Flex / Reimagine)</Label>
                <Select value={mode} onChange={(e) => setMode(e.target.value)}>
                  {LUMA_MODES.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label}
                    </option>
                  ))}
                </Select>
              </div>
            )}

            {/* 8 Style Presets */}
            <div className="space-y-1.5">
              <Label>Animation Style Presets</Label>
              <div className="grid grid-cols-2 gap-2">
                {ANIMATION_STYLE_PRESETS.map((p) => (
                  <button
                    key={p.key}
                    type="button"
                    onClick={() => handlePresetClick(p.key)}
                    className={`group flex items-center gap-2 rounded-lg border p-2 text-left transition ${
                      presetKey === p.key
                        ? "border-primary bg-primary/15"
                        : "border-border bg-background/40 hover:bg-secondary/50"
                    }`}
                  >
                    <span
                      className={`h-6 w-6 shrink-0 rounded-md bg-gradient-to-br ${p.swatchGradient}`}
                    />
                    <span className="truncate text-xs font-medium">{p.label}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <Label>Style Prompt</Label>
              <Textarea
                rows={3}
                value={prompt}
                placeholder="Describe the animation style, lighting, and texture..."
                onChange={(e) => setPrompt(e.target.value)}
              />
            </div>

            <div className="space-y-1.5">
              <Label>Optional First-Frame Reference Image (Luma)</Label>
              <label className="flex cursor-pointer items-center justify-between rounded-lg border border-dashed border-border bg-background/40 px-3 py-2 text-xs text-muted-foreground hover:border-primary/60">
                <span className="flex items-center gap-2 truncate">
                  <Upload className="h-3.5 w-3.5 shrink-0" />
                  {uploadingFrame
                    ? "Uploading reference…"
                    : firstFrameName ?? "Attach PNG/JPG/WebP style frame"}
                </span>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={(e) => handleFirstFrameUpload(e.target.files?.[0] ?? null)}
                />
              </label>
            </div>

            {!limitCheck.valid && (
              <Alert variant="warning">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
                <span className="text-xs">{limitCheck.error}</span>
              </Alert>
            )}

            <div className="rounded-lg border border-border bg-background/60 p-3 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Estimated cost</span>
                <span className="text-sm font-bold text-foreground">{estimatedCredits} credits</span>
              </div>
              <div className="mt-1 flex items-center justify-between text-[11px] text-muted-foreground">
                <span>Provider limits</span>
                <span>
                  Max {LUMA_LIMITS.maxSizeMb} MB ·{" "}
                  {provider === "luma" ? (model === "ray-2" ? "10s" : "15s") : "30s"}
                </span>
              </div>
            </div>

            <Button
              className="w-full"
              size="lg"
              disabled={submitting || !limitCheck.valid}
              onClick={openConsentGate}
            >
              {submitting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Wand2 className="h-4 w-4" />
              )}
              Generate Animation ({estimatedCredits} cr)
            </Button>
          </CardContent>
        </Card>
      </div>

      {/* Mandatory User Consent Modal before sending media to a third-party AI provider */}
      <Modal
        open={consentOpen}
        onClose={() => setConsentOpen(false)}
        title="Third-Party Video Processing Consent"
        description="Please confirm before your source video is sent externally."
        maxWidthClass="max-w-lg"
      >
        <div className="space-y-4">
          <Alert variant="warning">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
            <div className="text-xs">
              Your selected video clip (and optional first-frame reference image) will be transferred
              server-to-server via temporary signed URL to{" "}
              <strong>{provider === "luma" ? "Luma Labs (Modify Video API)" : "Runway API"}</strong>{" "}
              to generate the animated output.
            </div>
          </Alert>

          <label className="flex items-start gap-2.5 text-xs text-foreground">
            <input
              type="checkbox"
              className="mt-0.5 h-4 w-4 accent-violet-500"
              checked={consentChecked}
              onChange={(e) => setConsentChecked(e.target.checked)}
            />
            <span>
              I own the rights to this video and consent to sending it to{" "}
              <strong>{provider === "luma" ? "Luma Labs" : "Runway"}</strong> for AI stylization.
              I understand {estimatedCredits} credits will be deducted (auto-refunded if the job
              fails).
            </span>
          </label>

          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setConsentOpen(false)}>
              Cancel
            </Button>
            <Button disabled={!consentChecked} onClick={confirmAndSubmit}>
              Confirm &amp; Start Animation
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
