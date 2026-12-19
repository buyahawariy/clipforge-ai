"use client";

import { useRef, useState } from "react";
import * as tus from "tus-js-client";
import { AlertTriangle, CheckCircle2, Film, Loader2, UploadCloud } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Progress, Alert } from "@/components/ui/primitives";
import { Switch } from "@/components/ui/primitives";
import { Label } from "@/components/ui/input";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { validateVideoUpload } from "@/lib/video-validation";
import { formatBytes, formatDuration } from "@/lib/utils";

interface ExtractedMetadata {
  durationSeconds: number;
  width: number;
  height: number;
  thumbnailBlob: Blob | null;
  thumbnailPreviewUrl: string | null;
}

async function extractVideoMetadata(file: File): Promise<ExtractedMetadata> {
  return new Promise((resolve) => {
    const objectUrl = URL.createObjectURL(file);
    const video = document.createElement("video");
    video.preload = "metadata";
    video.muted = true;
    video.playsInline = true;
    video.src = objectUrl;

    const cleanup = () => {
      video.removeAttribute("src");
      video.load();
    };

    const failSafe = setTimeout(() => {
      cleanup();
      resolve({
        durationSeconds: 0,
        width: 0,
        height: 0,
        thumbnailBlob: null,
        thumbnailPreviewUrl: null,
      });
    }, 8000);

    video.onloadeddata = () => {
      const targetTime = Math.min(1.0, Math.max(0.1, video.duration * 0.1));
      video.currentTime = Number.isFinite(targetTime) ? targetTime : 0;
    };

    video.onseeked = () => {
      clearTimeout(failSafe);
      const width = video.videoWidth || 0;
      const height = video.videoHeight || 0;
      const durationSeconds = Number.isFinite(video.duration) ? Number(video.duration.toFixed(2)) : 0;

      try {
        const canvas = document.createElement("canvas");
        const targetW = Math.min(640, width || 640);
        const targetH = height > 0 ? Math.round((targetW / width) * height) : 360;
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext("2d");
        if (ctx) {
          ctx.drawImage(video, 0, 0, targetW, targetH);
          const previewUrl = canvas.toDataURL("image/jpeg", 0.8);
          canvas.toBlob(
            (blob) => {
              URL.revokeObjectURL(objectUrl);
              cleanup();
              resolve({
                durationSeconds,
                width,
                height,
                thumbnailBlob: blob,
                thumbnailPreviewUrl: previewUrl,
              });
            },
            "image/jpeg",
            0.82
          );
          return;
        }
      } catch {
        // Ignore canvas capture errors on unsupported codecs
      }

      URL.revokeObjectURL(objectUrl);
      cleanup();
      resolve({
        durationSeconds,
        width,
        height,
        thumbnailBlob: null,
        thumbnailPreviewUrl: null,
      });
    };

    video.onerror = () => {
      clearTimeout(failSafe);
      URL.revokeObjectURL(objectUrl);
      cleanup();
      resolve({
        durationSeconds: 0,
        width: 0,
        height: 0,
        thumbnailBlob: null,
        thumbnailPreviewUrl: null,
      });
    };
  });
}

export function ResumableVideoUploader({
  projectId,
  supabaseConfigured,
  onUploaded,
}: {
  projectId: string;
  supabaseConfigured: boolean;
  onUploaded?: () => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [meta, setMeta] = useState<ExtractedMetadata | null>(null);
  const [queueTranscribe, setQueueTranscribe] = useState(true);
  const [progress, setProgress] = useState(0);
  const [status, setStatus] = useState<"idle" | "probing" | "uploading" | "finalizing" | "done" | "error">("idle");
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  async function handleFileSelect(file: File | null) {
    setError(null);
    setSuccessMsg(null);
    setProgress(0);
    setMeta(null);

    if (!file) {
      setSelectedFile(null);
      return;
    }

    const check = validateVideoUpload({
      filename: file.name,
      mimeType: file.type,
      sizeBytes: file.size,
    });
    if (!check.valid) {
      setError(check.error ?? "Invalid video file.");
      setSelectedFile(null);
      return;
    }

    setSelectedFile(file);
    setStatus("probing");
    const extracted = await extractVideoMetadata(file);
    setMeta(extracted);
    setStatus("idle");
  }

  async function handleUpload() {
    if (!selectedFile) return;
    setError(null);
    setSuccessMsg(null);

    if (!supabaseConfigured) {
      setError(
        "Supabase Storage is not configured. Add NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY to enable real resumable uploads."
      );
      return;
    }

    const supabase = createSupabaseBrowserClient();
    if (!supabase) {
      setError("Supabase browser client unavailable.");
      return;
    }

    setStatus("uploading");
    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (!session?.access_token) {
        throw new Error("Please sign in before uploading videos.");
      }

      const initRes = await fetch("/api/videos/init-upload", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectId,
          filename: selectedFile.name,
          mimeType: selectedFile.type || "video/mp4",
          sizeBytes: selectedFile.size,
          durationSeconds: meta?.durationSeconds || undefined,
          width: meta?.width || undefined,
          height: meta?.height || undefined,
        }),
      });
      const initJson = await initRes.json();
      if (!initRes.ok) {
        throw new Error(initJson.error ?? initJson.message ?? "Failed to initialize upload.");
      }

      const { asset, storageBucket, storagePath, suggestedThumbnailPath, tusEndpoint } = initJson;

      // Real TUS resumable upload to Supabase Storage
      await new Promise<void>((resolve, reject) => {
        const upload = new tus.Upload(selectedFile, {
          endpoint: tusEndpoint,
          retryDelays: [0, 2000, 5000, 10000],
          headers: {
            authorization: `Bearer ${session.access_token}`,
            "x-upsert": "true",
          },
          uploadDataDuringCreation: true,
          removeFingerprintOnSuccess: true,
          metadata: {
            bucketName: storageBucket,
            objectName: storagePath,
            contentType: asset.mime_type,
            cacheControl: "3600",
          },
          chunkSize: 6 * 1024 * 1024, // Supabase recommends 6 MB chunks
          onError: (err) => reject(err),
          onProgress: (bytesUploaded, bytesTotal) => {
            setProgress(Math.round((bytesUploaded / bytesTotal) * 100));
          },
          onSuccess: () => resolve(),
        });
        upload.start();
      });

      setStatus("finalizing");

      // Upload extracted thumbnail if available
      let thumbnailPath: string | undefined;
      if (meta?.thumbnailBlob && suggestedThumbnailPath) {
        const { error: thumbErr } = await supabase.storage
          .from("thumbnails")
          .upload(suggestedThumbnailPath, meta.thumbnailBlob, {
            contentType: "image/jpeg",
            upsert: true,
          });
        if (!thumbErr) thumbnailPath = suggestedThumbnailPath;
      }

      const completeRes = await fetch("/api/videos/complete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          videoAssetId: asset.id,
          durationSeconds: meta?.durationSeconds || undefined,
          width: meta?.width || undefined,
          height: meta?.height || undefined,
          thumbnailPath,
          queueTranscription: queueTranscribe,
        }),
      });
      const completeJson = await completeRes.json();
      if (!completeRes.ok) {
        throw new Error(completeJson.error ?? "Upload completed but finalization failed.");
      }

      setStatus("done");
      setSuccessMsg(
        completeJson.warning
          ? completeJson.warning
          : queueTranscribe
            ? "Video uploaded and queued for faster-whisper transcription in the Python worker."
            : "Video uploaded to Supabase Storage successfully."
      );
      setSelectedFile(null);
      setMeta(null);
      setProgress(100);
      onUploaded?.();
    } catch (err) {
      setStatus("error");
      setError(err instanceof Error ? err.message : "Upload failed.");
    }
  }

  return (
    <div className="space-y-4">
      <div
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          handleFileSelect(e.dataTransfer.files?.[0] ?? null);
        }}
        className="flex flex-col items-center justify-center rounded-xl border-2 border-dashed border-border bg-background/40 px-6 py-8 text-center transition hover:border-primary/60"
      >
        <UploadCloud className="mb-3 h-8 w-8 text-primary" />
        <p className="text-sm font-medium">Drag &amp; drop MP4, MOV, or WebM here</p>
        <p className="mt-1 text-xs text-muted-foreground">
          Resumable 6 MB chunked TUS upload directly to Supabase Storage (max 500 MB)
        </p>
        <input
          ref={inputRef}
          type="file"
          accept="video/mp4,video/quicktime,video/webm,.mp4,.mov,.webm"
          className="hidden"
          onChange={(e) => handleFileSelect(e.target.files?.[0] ?? null)}
        />
        <Button
          variant="outline"
          size="sm"
          className="mt-4"
          onClick={() => inputRef.current?.click()}
          disabled={status === "uploading" || status === "finalizing"}
        >
          Choose video file
        </Button>
      </div>

      {status === "probing" && (
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
          Reading duration, resolution, and thumbnail preview…
        </div>
      )}

      {selectedFile && (
        <div className="rounded-lg border border-border bg-background/60 p-4">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
            {meta?.thumbnailPreviewUrl ? (
              <img
                src={meta.thumbnailPreviewUrl}
                alt="Extracted video thumbnail"
                className="h-20 w-36 shrink-0 rounded-md border border-border object-cover"
              />
            ) : (
              <div className="flex h-20 w-36 shrink-0 items-center justify-center rounded-md border border-border bg-secondary">
                <Film className="h-6 w-6 text-muted-foreground" />
              </div>
            )}
            <div className="min-w-0 flex-1 space-y-1">
              <p className="truncate text-sm font-medium">{selectedFile.name}</p>
              <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                <span>Size: {formatBytes(selectedFile.size)}</span>
                <span>Duration: {meta?.durationSeconds ? formatDuration(meta.durationSeconds) : "Pending probe"}</span>
                <span>
                  Resolution: {meta?.width && meta?.height ? `${meta.width}×${meta.height}` : "Pending probe"}
                </span>
              </div>
              <div className="flex items-center gap-2 pt-2">
                <Switch
                  id="queue-transcribe"
                  checked={queueTranscribe}
                  onCheckedChange={setQueueTranscribe}
                />
                <Label htmlFor="queue-transcribe" className="cursor-pointer text-xs text-foreground">
                  Queue faster-whisper word-level transcription automatically
                </Label>
              </div>
            </div>
            <Button
              onClick={handleUpload}
              disabled={status === "uploading" || status === "finalizing"}
            >
              {status === "uploading" || status === "finalizing" ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  {status === "finalizing" ? "Finalizing…" : `${progress}%`}
                </>
              ) : (
                "Upload Video"
              )}
            </Button>
          </div>
          {(status === "uploading" || status === "finalizing") && (
            <Progress value={progress} className="mt-3" />
          )}
        </div>
      )}

      {error && (
        <Alert variant="destructive">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span className="text-xs">{error}</span>
        </Alert>
      )}

      {successMsg && (
        <Alert variant="success">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          <span className="text-xs">{successMsg}</span>
        </Alert>
      )}
    </div>
  );
}
