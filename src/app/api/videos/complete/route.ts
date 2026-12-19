import { NextResponse } from "next/server";
import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { isPublicSupabaseConfigured } from "@/lib/config";
import { DEFAULT_CREDIT_COSTS, estimateTranscriptionCost } from "@/lib/credits";
import type { CreditCostsConfig } from "@/lib/types";

const CompleteUploadSchema = z.object({
  videoAssetId: z.string().uuid(),
  durationSeconds: z.number().positive().optional(),
  width: z.number().int().positive().optional(),
  height: z.number().int().positive().optional(),
  thumbnailPath: z.string().optional(),
  queueTranscription: z.boolean().default(true),
});

export async function POST(request: Request) {
  if (!isPublicSupabaseConfigured()) {
    return NextResponse.json({ error: "SUPABASE_NOT_CONFIGURED" }, { status: 503 });
  }
  const supabase = await createSupabaseServerClient();
  const admin = createSupabaseAdminClient();
  const {
    data: { user },
  } = await supabase!.auth.getUser();
  if (!user) return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });

  const body = await request.json().catch(() => null);
  const parsed = CompleteUploadSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }

  const { data: asset } = await supabase!
    .from("video_assets")
    .select("*")
    .eq("id", parsed.data.videoAssetId)
    .eq("user_id", user.id)
    .single();
  if (!asset) return NextResponse.json({ error: "Video asset not found" }, { status: 404 });

  const duration = parsed.data.durationSeconds ?? asset.duration_seconds ?? 60;

  const { data: updated, error: updateErr } = await supabase!
    .from("video_assets")
    .update({
      duration_seconds: parsed.data.durationSeconds ?? asset.duration_seconds,
      width: parsed.data.width ?? asset.width,
      height: parsed.data.height ?? asset.height,
      thumbnail_path: parsed.data.thumbnailPath ?? asset.thumbnail_path,
      upload_status: "uploaded",
      processing_status: parsed.data.queueTranscription ? "queued" : "idle",
    })
    .eq("id", asset.id)
    .select()
    .single();

  if (updateErr) return NextResponse.json({ error: updateErr.message }, { status: 500 });

  let queuedJob = null;
  if (parsed.data.queueTranscription) {
    if (!admin) {
      return NextResponse.json(
        {
          asset: updated,
          warning: "Video saved, but SUPABASE_SERVICE_ROLE_KEY is missing so credit-checked job queueing was skipped.",
        },
        { status: 200 }
      );
    }

    const { data: costRow } = await admin
      .from("app_settings")
      .select("value")
      .eq("key", "credit_costs")
      .single();
    const costs = (costRow?.value as CreditCostsConfig | null) ?? DEFAULT_CREDIT_COSTS;
    const cost = estimateTranscriptionCost(duration, costs);
    const idempotencyKey = `transcribe:${asset.id}:v1`;

    if (cost > 0) {
      const { error: deductErr } = await admin.rpc("deduct_credits", {
        p_user_id: user.id,
        p_amount: cost,
        p_reason: `Transcribe video: ${asset.original_filename}`,
        p_idempotency_key: idempotencyKey,
        p_reference_type: "video_asset",
        p_reference_id: asset.id,
      });
      if (deductErr) {
        return NextResponse.json(
          { error: deductErr.message, asset: updated },
          { status: deductErr.message.includes("INSUFFICIENT_CREDITS") ? 402 : 500 }
        );
      }
    }

    const { data: job, error: jobErr } = await admin
      .from("jobs")
      .insert({
        user_id: user.id,
        job_type: "transcribe",
        status: "queued",
        payload: {
          video_asset_id: asset.id,
          project_id: asset.project_id,
          storage_bucket: asset.storage_bucket,
          storage_path: asset.storage_path,
        },
        credit_idempotency_key: idempotencyKey,
        credit_cost: cost,
      })
      .select()
      .single();

    if (jobErr) return NextResponse.json({ error: jobErr.message }, { status: 500 });
    queuedJob = job;

    await admin
      .from("projects")
      .update({ status: "processing" })
      .eq("id", asset.project_id);
  }

  return NextResponse.json({ asset: updated, job: queuedJob });
}
