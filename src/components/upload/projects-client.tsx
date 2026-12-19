"use client";

import { useState } from "react";
import Link from "next/link";
import { AlertTriangle, FolderPlus, Film, Loader2, ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Label, Textarea } from "@/components/ui/input";
import { Alert, Modal } from "@/components/ui/primitives";
import { StatusBadge, EmptyState } from "@/components/layout/status-badge";
import { ResumableVideoUploader } from "@/components/upload/resumable-video-uploader";
import type { Project, VideoAsset } from "@/lib/types";
import { formatBytes, formatDuration, formatRelativeDate } from "@/lib/utils";

export function ProjectsClient({
  initialProjects,
  supabaseConfigured,
  demoMode,
}: {
  initialProjects: Array<Project & { video_assets?: VideoAsset[] }>;
  supabaseConfigured: boolean;
  demoMode: boolean;
}) {
  const [projects, setProjects] = useState(initialProjects);
  const [createOpen, setCreateOpen] = useState(false);
  const [uploadProjectId, setUploadProjectId] = useState<string | null>(
    initialProjects[0]?.id ?? null
  );
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleCreateProject(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!title.trim()) return;

    if (demoMode) {
      setError("Supabase is not configured. Connect your Supabase project to create real projects.");
      return;
    }

    setCreating(true);
    try {
      const res = await fetch("/api/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: title.trim(), description: description.trim() || undefined }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? json.message ?? "Failed to create project.");
      setProjects((prev) => [{ ...json.project, video_assets: [] }, ...prev]);
      setUploadProjectId(json.project.id);
      setTitle("");
      setDescription("");
      setCreateOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Create failed.");
    } finally {
      setCreating(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight">My Projects</h1>
            {demoMode && <Badge variant="warning">DEMO DATA</Badge>}
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            Upload MP4, MOV, or WebM videos with resumable TUS upload directly to Supabase Storage.
          </p>
        </div>
        <Button onClick={() => setCreateOpen(true)}>
          <FolderPlus className="h-4 w-4" />
          New Project
        </Button>
      </div>

      {uploadProjectId && (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm">
              Upload Source Video →{" "}
              <span className="text-primary">
                {projects.find((p) => p.id === uploadProjectId)?.title ?? "Project"}
              </span>
            </CardTitle>
            <CardDescription>
              Extracts duration, resolution, file size &amp; thumbnail automatically before queueing transcription.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ResumableVideoUploader
              projectId={uploadProjectId}
              supabaseConfigured={supabaseConfigured}
              onUploaded={() => {
                if (!demoMode) window.location.reload();
              }}
            />
          </CardContent>
        </Card>
      )}

      {projects.length === 0 ? (
        <EmptyState
          icon={<Film className="h-5 w-5" />}
          title="No projects yet"
          description="Create your first project to upload a video, generate transcripts, and discover viral clips."
          action={
            <Button onClick={() => setCreateOpen(true)}>
              <FolderPlus className="h-4 w-4" />
              Create Project
            </Button>
          }
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {projects.map((proj) => {
            const assets = proj.video_assets ?? [];
            return (
              <Card key={proj.id}>
                <CardHeader className="pb-3">
                  <div className="flex items-start justify-between gap-2">
                    <CardTitle className="text-base leading-snug">{proj.title}</CardTitle>
                    <StatusBadge status={proj.status} />
                  </div>
                  {proj.description && (
                    <CardDescription className="text-xs">{proj.description}</CardDescription>
                  )}
                </CardHeader>
                <CardContent className="space-y-3">
                  {assets.length === 0 ? (
                    <p className="text-xs text-muted-foreground">No video uploaded yet.</p>
                  ) : (
                    <div className="space-y-2">
                      {assets.map((v) => (
                        <div
                          key={v.id}
                          className="flex items-center justify-between gap-3 rounded-lg border border-border bg-background/60 px-3 py-2 text-xs"
                        >
                          <div className="min-w-0">
                            <p className="truncate font-medium">{v.original_filename}</p>
                            <p className="text-[11px] text-muted-foreground">
                              {formatDuration(v.duration_seconds)} ·{" "}
                              {v.width && v.height ? `${v.width}×${v.height}` : "—"} ·{" "}
                              {formatBytes(v.file_size_bytes)}
                            </p>
                          </div>
                          <StatusBadge status={v.processing_status} />
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 text-xs text-muted-foreground">
                    <span>{formatRelativeDate(proj.created_at)}</span>
                    <div className="flex gap-2">
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => setUploadProjectId(proj.id)}
                      >
                        Upload video
                      </Button>
                      <Link href={`/clip-finder?projectId=${proj.id}`}>
                        <Button size="sm" variant="outline">
                          Open Clips
                          <ArrowRight className="h-3.5 w-3.5" />
                        </Button>
                      </Link>
                    </div>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Create New Project"
        description="Group your source video, transcript, clips, exports, and animations."
        maxWidthClass="max-w-lg"
      >
        <form onSubmit={handleCreateProject} className="space-y-4">
          {error && (
            <Alert variant="destructive">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span className="text-xs">{error}</span>
            </Alert>
          )}
          <div className="space-y-1.5">
            <Label htmlFor="proj-title">Project Title</Label>
            <Input
              id="proj-title"
              required
              placeholder="e.g. Founder Podcast Ep. 15"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="proj-desc">Description (optional)</Label>
            <Textarea
              id="proj-desc"
              rows={2}
              placeholder="Notes about this episode or campaign"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={creating}>
              {creating && <Loader2 className="h-4 w-4 animate-spin" />}
              Create Project
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
