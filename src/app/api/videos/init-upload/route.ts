import { NextResponse } from "next/server";
import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { isPublicSupabaseConfigured } from "@/lib/config";
import { validateVideoUpload } from "@/lib/video-validation";

const InitUploadSchema = z.object({
  projectId: z.string().uuid(),
  filename: z.string().min(1).max(255),
  mimeType: z.string(),
  sizeBytes: z.number().int().positive(),
  durationSeconds: z.number().positive().optional(),
  width: z.number().int().positive().optional(),
  height: z.number().int().positive().optional(),
});

export async function POST(request: Request) {
  if (!isPublicSupabaseConfigured()) {
    return NextResponse.json(
      { error: "SUPABASE_NOT_CONFIGURED", message: "Supabase Storage is not configured." },
      { status: 503 }
    );
  }
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase!.auth.getUser();
  if (!user) return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });

  const body = await request.json().catch(() => null);
  const parsed = InitUploadSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }

  // Read admin-configured upload limits
  const { data: limitRow } = await supabase!
    .from("app_settings")
    .select("value")
    .eq("key", "upload_limits")
    .single();
  const maxSizeMb = Number((limitRow?.value as { max_file_size_mb?: number } | null)?.max_file_size_mb ?? 500);

  const check = validateVideoUpload({
    filename: parsed.data.filename,
    mimeType: parsed.data.mimeType,
    sizeBytes: parsed.data.sizeBytes,
    maxSizeMb,
  });

  if (!check.valid || !check.mimeType) {
    return NextResponse.json({ error: check.error }, { status: 400 });
  }

  // Verify project ownership
  const { data: project } = await supabase!
    .from("projects")
    .select("id")
    .eq("id", parsed.data.projectId)
    .eq("user_id", user.id)
    .single();
  if (!project) {
    return NextResponse.json({ error: "Project not found" }, { status: 404 });
  }

  const safeName = parsed.data.filename.replace(/[^a-zA-Z0-9._-]/g, "_");
  const assetId = crypto.randomUUID();
  const storagePath = `${user.id}/${parsed.data.projectId}/${assetId}-${safeName}`;
  const thumbnailPath = `${user.id}/${parsed.data.projectId}/${assetId}-thumb.jpg`;

  const { data: asset, error } = await supabase!
    .from("video_assets")
    .insert({
      id: assetId,
      project_id: parsed.data.projectId,
      user_id: user.id,
      original_filename: parsed.data.filename,
      storage_bucket: "videos",
      storage_path: storagePath,
      thumbnail_path: null,
      mime_type: check.mimeType,
      file_size_bytes: parsed.data.sizeBytes,
      duration_seconds: parsed.data.durationSeconds ?? null,
      width: parsed.data.width ?? null,
      height: parsed.data.height ?? null,
      upload_status: "uploading",
      processing_status: "idle",
    })
    .select()
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  return NextResponse.json(
    {
      asset,
      storageBucket: "videos",
      storagePath,
      suggestedThumbnailPath: thumbnailPath,
      tusEndpoint: `${process.env.NEXT_PUBLIC_SUPABASE_URL!.replace(/\/+$/, "")}/storage/v1/upload/resumable`,
    },
    { status: 201 }
  );
}
