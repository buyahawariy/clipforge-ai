import { NextResponse } from "next/server";
import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { isPublicSupabaseConfigured } from "@/lib/config";
import { getLLMClipProvider } from "@/lib/providers/llm";
import { DEFAULT_CREDIT_COSTS, estimateClipFinderCost } from "@/lib/credits";
import type { CreditCostsConfig, TranscriptSegment } from "@/lib/types";

const FindClipsSchema = z.object({
  videoAssetId: z.string().uuid(),
  minClips: z.number().int().min(1).max(10).default(5),
  maxClips: z.number().int().min(1).max(10).default(10),
  requestId: z.string().min(6).max(120).optional(),
});

export async function POST(request: Request) {
  if (!isPublicSupabaseConfigured()) {
    return NextResponse.json(
      { error: "SUPABASE_NOT_CONFIGURED", message: "Connect Supabase to run AI Clip Finder." },
      { status: 503 }
    );
  }

  const provider = getLLMClipProvider();
  if (!provider.isConfigured()) {
    return NextResponse.json(
      {
        error: "LLM_NOT_CONFIGURED",
        message: "Configure GEMINI_API_KEY (or LLM_BASE_URL + LLM_API_KEY) on the server before running AI Clip Finder.",
      },
      { status: 503 }
    );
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
  const parsed = FindClipsSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }

  const { data: video } = await supabase!
    .from("video_assets")
    .select("id, project_id, original_filename")
    .eq("id", parsed.data.videoAssetId)
    .eq("user_id", user.id)
    .single();
  if (!video) return NextResponse.json({ error: "Video asset not found" }, { status: 404 });

  const { data: transcript } = await supabase!
    .from("transcripts")
    .select("*")
    .eq("video_asset_id", video.id)
    .eq("user_id", user.id)
    .single();

  const segments = (transcript?.segments ?? []) as TranscriptSegment[];
  if (!transcript || segments.length === 0) {
    return NextResponse.json(
      {
        error: "NO_TRANSCRIPT",
        message: "No transcript exists for this video yet. Run the Python worker transcription job first.",
      },
      { status: 400 }
    );
  }

  const { data: costRow } = await admin
    .from("app_settings")
    .select("value")
    .eq("key", "credit_costs")
    .single();
  const costs = (costRow?.value as CreditCostsConfig | null) ?? DEFAULT_CREDIT_COSTS;
  const creditCost = estimateClipFinderCost(costs);
  const idempotencyKey = `find_clips:${video.id}:${parsed.data.requestId ?? Date.now()}`;

  if (creditCost > 0) {
    const { error: deductErr } = await admin.rpc("deduct_credits", {
      p_user_id: user.id,
      p_amount: creditCost,
      p_reason: `AI Clip Finder: ${video.original_filename}`,
      p_idempotency_key: idempotencyKey,
      p_reference_type: "video_asset",
      p_reference_id: video.id,
    });
    if (deductErr) {
      return NextResponse.json(
        { error: deductErr.message },
        { status: deductErr.message.includes("INSUFFICIENT_CREDITS") ? 402 : 500 }
      );
    }
  }

  try {
    const result = await provider.selectClips({
      segments,
      minClips: parsed.data.minClips,
      maxClips: parsed.data.maxClips,
      videoTitle: video.original_filename,
    });

    if (result.clips.length === 0) {
      throw new Error("The LLM returned zero clips matching real transcript segments.");
    }

    const rows = result.clips.map((c) => ({
      project_id: video.project_id,
      video_asset_id: video.id,
      user_id: user.id,
      title: c.title,
      start_seconds: c.start_seconds,
      end_seconds: c.end_seconds,
      excerpt: c.excerpt,
      hook: c.hook,
      caption: c.caption,
      reason: c.reason,
      viral_score: c.viral_score,
      suggested_aspect_ratio: c.suggested_aspect_ratio,
      aspect_ratio: c.suggested_aspect_ratio,
      source_provider: result.provider,
      source_model: result.model,
      status: "ready",
    }));

    const { data: savedClips, error: insertErr } = await admin
      .from("clips")
      .insert(rows)
      .select();

    if (insertErr) throw new Error(insertErr.message);

    await admin
      .from("video_assets")
      .update({ processing_status: "ready" })
      .eq("id", video.id);

    return NextResponse.json({
      provider: result.provider,
      model: result.model,
      creditCost,
      clips: savedClips ?? [],
    });
  } catch (err) {
    // Auto-refund according to app_settings.refund_policy on failure
    if (creditCost > 0) {
      await admin.rpc("refund_credits", {
        p_user_id: user.id,
        p_original_idempotency_key: idempotencyKey,
        p_reason: "Auto-refund: AI Clip Finder failed",
      });
    }
    const message = err instanceof Error ? err.message : "AI Clip Finder failed";
    return NextResponse.json({ error: message, refunded: creditCost > 0 }, { status: 502 });
  }
}
