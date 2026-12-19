import { NextResponse } from "next/server";
import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { isPublicSupabaseConfigured } from "@/lib/config";
import { DEFAULT_CREDIT_COSTS, estimateExportCost } from "@/lib/credits";
import type { CreditCostsConfig } from "@/lib/types";

const CreateExportSchema = z.object({
  clipId: z.string().uuid(),
  aspectRatio: z.enum(["9:16", "1:1", "16:9"]).default("9:16"),
  cropMode: z.enum(["auto_face", "center", "left", "right", "manual"]).default("auto_face"),
  cropX: z.number().min(0).max(1).default(0.5),
  cropY: z.number().min(0).max(1).default(0.5),
  startSeconds: z.number().min(0).optional(),
  endSeconds: z.number().positive().optional(),
  burnSubtitles: z.boolean().default(true),
  subtitleStyle: z.record(z.unknown()).optional(),
  watermarkEnabled: z.boolean().default(false),
  watermarkText: z.string().max(64).optional(),
  watermarkPosition: z
    .enum(["top_left", "top_right", "bottom_left", "bottom_right"])
    .default("top_right"),
  requestId: z.string().min(6).max(120).optional(),
});

export async function GET() {
  if (!isPublicSupabaseConfigured()) {
    return NextResponse.json({ error: "SUPABASE_NOT_CONFIGURED" }, { status: 503 });
  }
  const supabase = await createSupabaseServerClient();
  const admin = createSupabaseAdminClient();
  const {
    data: { user },
  } = await supabase!.auth.getUser();
  if (!user) return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });

  const { data, error } = await supabase!
    .from("export_jobs")
    .select("*, clips(title)")
    .order("created_at", { ascending: false })
    .limit(50);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const enriched = await Promise.all(
    (data ?? []).map(async (row) => {
      let downloadUrl: string | null = null;
      if (row.output_storage_path && admin) {
        const { data: signed } = await admin.storage
          .from("exports")
          .createSignedUrl(row.output_storage_path, 3600);
        downloadUrl = signed?.signedUrl ?? null;
      }
      return {
        ...row,
        clip_title: (row.clips as { title?: string } | null)?.title ?? null,
        download_url: downloadUrl,
      };
    })
  );

  return NextResponse.json({ exports: enriched });
}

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
  if (!admin) {
    return NextResponse.json({ error: "SUPABASE_SERVICE_ROLE_KEY_MISSING" }, { status: 503 });
  }

  const body = await request.json().catch(() => null);
  const parsed = CreateExportSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }

  const { data: clip } = await supabase!
    .from("clips")
    .select("*, video_assets(storage_bucket, storage_path)")
    .eq("id", parsed.data.clipId)
    .eq("user_id", user.id)
    .single();
  if (!clip) return NextResponse.json({ error: "Clip not found" }, { status: 404 });

  const startSeconds = parsed.data.startSeconds ?? Number(clip.start_seconds);
  const endSeconds = parsed.data.endSeconds ?? Number(clip.end_seconds);
  if (endSeconds <= startSeconds) {
    return NextResponse.json({ error: "End time must be greater than start time." }, { status: 400 });
  }

  const { data: costRow } = await admin
    .from("app_settings")
    .select("value")
    .eq("key", "credit_costs")
    .single();
  const costs = (costRow?.value as CreditCostsConfig | null) ?? DEFAULT_CREDIT_COSTS;
  const creditCost = estimateExportCost(costs);
  const idempotencyKey = `export_clip:${clip.id}:${parsed.data.requestId ?? crypto.randomUUID()}`;

  let txId: string | null = null;
  if (creditCost > 0) {
    const { data: txData, error: deductErr } = await admin.rpc("deduct_credits", {
      p_user_id: user.id,
      p_amount: creditCost,
      p_reason: `MP4 export (${parsed.data.aspectRatio}): ${clip.title}`,
      p_idempotency_key: idempotencyKey,
      p_reference_type: "clip",
      p_reference_id: clip.id,
    });
    if (deductErr) {
      return NextResponse.json(
        { error: deductErr.message },
        { status: deductErr.message.includes("INSUFFICIENT_CREDITS") ? 402 : 500 }
      );
    }
    txId = (Array.isArray(txData) ? txData[0]?.tx_id : null) ?? null;
  }

  const renderOptions = {
    start_seconds: startSeconds,
    end_seconds: endSeconds,
    aspect_ratio: parsed.data.aspectRatio,
    crop_mode: parsed.data.cropMode,
    crop_x: parsed.data.cropX,
    crop_y: parsed.data.cropY,
    burn_subtitles: parsed.data.burnSubtitles,
    subtitle_style: parsed.data.subtitleStyle ?? clip.subtitle_style,
    watermark_enabled: parsed.data.watermarkEnabled,
    watermark_text: parsed.data.watermarkText ?? clip.watermark_text ?? "",
    watermark_position: parsed.data.watermarkPosition,
  };

  const { data: exportJob, error: expErr } = await admin
    .from("export_jobs")
    .insert({
      user_id: user.id,
      project_id: clip.project_id,
      video_asset_id: clip.video_asset_id,
      clip_id: clip.id,
      export_type: "mp4",
      aspect_ratio: parsed.data.aspectRatio,
      render_options: renderOptions,
      duration_seconds: Number((endSeconds - startSeconds).toFixed(3)),
      status: "queued",
      credit_cost: creditCost,
      credit_tx_id: txId,
    })
    .select()
    .single();
  if (expErr) return NextResponse.json({ error: expErr.message }, { status: 500 });

  const videoAsset = clip.video_assets as { storage_bucket: string; storage_path: string } | null;
  const { data: queueJob, error: qErr } = await admin
    .from("jobs")
    .insert({
      user_id: user.id,
      job_type: "export_clip",
      status: "queued",
      payload: {
        export_job_id: exportJob.id,
        clip_id: clip.id,
        video_asset_id: clip.video_asset_id,
        source_bucket: videoAsset?.storage_bucket ?? "videos",
        source_path: videoAsset?.storage_path,
        ...renderOptions,
      },
      credit_idempotency_key: idempotencyKey,
      credit_cost: creditCost,
    })
    .select()
    .single();
  if (qErr) return NextResponse.json({ error: qErr.message }, { status: 500 });

  await admin.from("clips").update({ status: "exporting" }).eq("id", clip.id);

  return NextResponse.json({ exportJob, job: queueJob }, { status: 201 });
}
