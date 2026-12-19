import { NextResponse } from "next/server";
import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { isPublicSupabaseConfigured } from "@/lib/config";
import { getAnimationProvider } from "@/lib/providers/animation";
import { validateAnimationInput } from "@/lib/video-validation";
import { DEFAULT_CREDIT_COSTS, estimateAnimationCost } from "@/lib/credits";
import type { CreditCostsConfig } from "@/lib/types";

const CreateAnimationSchema = z.object({
  provider: z.enum(["luma", "runway"]).default("luma"),
  model: z.string().min(1),
  mode: z.string().min(1).default("flex_2"),
  presetKey: z.string().default("custom"),
  prompt: z.string().trim().min(3).max(2000),
  sourceStoragePath: z.string().min(3),
  sourceDurationSeconds: z.number().positive(),
  sourceSizeBytes: z.number().int().positive(),
  firstFrameStoragePath: z.string().optional().nullable(),
  projectId: z.string().uuid().optional().nullable(),
  videoAssetId: z.string().uuid().optional().nullable(),
  clipId: z.string().uuid().optional().nullable(),
  consentAccepted: z.literal(true, {
    errorMap: () => ({
      message: "Explicit user consent is required before sending any video to a third-party AI provider.",
    }),
  }),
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
    .from("animation_jobs")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(50);

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const jobs = await Promise.all(
    (data ?? []).map(async (job) => {
      let sourceSignedUrl: string | null = null;
      if (admin && job.source_storage_path && !job.source_storage_path.startsWith("demo/")) {
        const { data: signed } = await admin.storage
          .from("videos")
          .createSignedUrl(job.source_storage_path, 3600);
        sourceSignedUrl = signed?.signedUrl ?? null;
      }
      return { ...job, source_signed_url: sourceSignedUrl };
    })
  );

  return NextResponse.json({ jobs });
}

export async function POST(request: Request) {
  if (!isPublicSupabaseConfigured()) {
    return NextResponse.json(
      { error: "SUPABASE_NOT_CONFIGURED", message: "Connect Supabase before submitting animation jobs." },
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
  const parsed = CreateAnimationSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }

  const input = parsed.data;
  const provider = getAnimationProvider(input.provider);

  if (!provider.isConfigured()) {
    return NextResponse.json(
      {
        error: "PROVIDER_NOT_CONFIGURED",
        message: `${provider.displayName} API key is not configured on the server. No video was sent and no credits were charged.`,
      },
      { status: 503 }
    );
  }

  // Enforce provider duration & file size limits BEFORE upload/API submission
  const limitCheck = validateAnimationInput({
    provider: input.provider,
    model: input.model,
    durationSeconds: input.sourceDurationSeconds,
    sizeBytes: input.sourceSizeBytes,
  });
  if (!limitCheck.valid) {
    return NextResponse.json({ error: limitCheck.error }, { status: 400 });
  }

  // Ensure user only accesses their own storage folder
  if (!input.sourceStoragePath.startsWith(`${user.id}/`)) {
    return NextResponse.json({ error: "Forbidden source storage path." }, { status: 403 });
  }

  const { data: costRow } = await admin
    .from("app_settings")
    .select("value")
    .eq("key", "credit_costs")
    .single();
  const costs = (costRow?.value as CreditCostsConfig | null) ?? DEFAULT_CREDIT_COSTS;
  const creditCost = estimateAnimationCost(
    input.provider,
    input.model,
    input.sourceDurationSeconds,
    costs
  );

  const idempotencyKey = `animate:${user.id}:${input.requestId ?? crypto.randomUUID()}`;
  let txId: string | null = null;
  if (creditCost > 0) {
    const { data: txData, error: deductErr } = await admin.rpc("deduct_credits", {
      p_user_id: user.id,
      p_amount: creditCost,
      p_reason: `Video-to-Animation (${input.provider}/${input.model}, ${Math.ceil(input.sourceDurationSeconds)}s)`,
      p_idempotency_key: idempotencyKey,
      p_reference_type: "animation_job",
    });
    if (deductErr) {
      return NextResponse.json(
        { error: deductErr.message },
        { status: deductErr.message.includes("INSUFFICIENT_CREDITS") ? 402 : 500 }
      );
    }
    txId = (Array.isArray(txData) ? txData[0]?.tx_id : null) ?? null;
  }

  // Create signed read URLs for Luma/Runway server-to-server transfer
  const { data: signedSource, error: signErr } = await admin.storage
    .from("videos")
    .createSignedUrl(input.sourceStoragePath, 3600);
  if (signErr || !signedSource?.signedUrl) {
    if (creditCost > 0) {
      await admin.rpc("refund_credits", {
        p_user_id: user.id,
        p_original_idempotency_key: idempotencyKey,
        p_reason: "Auto-refund: failed to sign source video URL",
      });
    }
    return NextResponse.json({ error: "Could not create signed source video URL." }, { status: 400 });
  }

  let firstFrameUrl: string | undefined;
  if (input.firstFrameStoragePath && input.firstFrameStoragePath.startsWith(`${user.id}/`)) {
    const { data: signedFrame } = await admin.storage
      .from("animation-references")
      .createSignedUrl(input.firstFrameStoragePath, 3600);
    firstFrameUrl = signedFrame?.signedUrl;
  }

  const appUrl = process.env.NEXT_PUBLIC_APP_URL?.trim().replace(/\/+$/, "");
  const webhookSecret = process.env.LUMA_WEBHOOK_SECRET?.trim();
  const callbackUrl =
    input.provider === "luma" && appUrl && !appUrl.includes("localhost")
      ? `${appUrl}/api/webhooks/luma${webhookSecret ? `?token=${encodeURIComponent(webhookSecret)}` : ""}`
      : undefined;

  const { data: jobRow, error: insertErr } = await admin
    .from("animation_jobs")
    .insert({
      user_id: user.id,
      project_id: input.projectId ?? null,
      video_asset_id: input.videoAssetId ?? null,
      clip_id: input.clipId ?? null,
      provider: input.provider,
      model: input.model,
      mode: input.mode,
      preset_key: input.presetKey,
      prompt: input.prompt,
      style_settings: {
        presetKey: input.presetKey,
        provider: input.provider,
        model: input.model,
        mode: input.mode,
        prompt: input.prompt,
      },
      source_storage_path: input.sourceStoragePath,
      source_duration_seconds: input.sourceDurationSeconds,
      source_size_bytes: input.sourceSizeBytes,
      first_frame_storage_path: input.firstFrameStoragePath ?? null,
      status: "queued",
      progress: 5,
      credit_cost: creditCost,
      credit_tx_id: txId,
      consent_accepted_at: new Date().toISOString(),
      consent_provider_name: provider.displayName,
    })
    .select()
    .single();
  if (insertErr || !jobRow) {
    if (creditCost > 0) {
      await admin.rpc("refund_credits", {
        p_user_id: user.id,
        p_original_idempotency_key: idempotencyKey,
        p_reason: "Auto-refund: could not persist animation job",
      });
    }
    return NextResponse.json({ error: insertErr?.message ?? "Failed to create job." }, { status: 500 });
  }

  try {
    const providerRes = await provider.submit({
      sourceUrl: signedSource.signedUrl,
      firstFrameUrl,
      model: input.model,
      mode: input.mode,
      prompt: input.prompt,
      durationSeconds: input.sourceDurationSeconds,
      sizeBytes: input.sourceSizeBytes,
      callbackUrl,
    });

    const { data: updated } = await admin
      .from("animation_jobs")
      .update({
        provider_job_id: providerRes.providerJobId,
        status: providerRes.status,
        progress: providerRes.progress,
        output_url: providerRes.outputUrl ?? null,
        raw_response: providerRes.raw,
      })
      .eq("id", jobRow.id)
      .select()
      .single();

    return NextResponse.json({ job: updated ?? jobRow }, { status: 201 });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Provider submission failed";
    await admin
      .from("animation_jobs")
      .update({
        status: "failed",
        error_message: message,
      })
      .eq("id", jobRow.id);

    if (creditCost > 0) {
      await admin.rpc("refund_credits", {
        p_user_id: user.id,
        p_original_idempotency_key: idempotencyKey,
        p_reason: `Auto-refund: ${input.provider} submit failed`,
      });
    }

    return NextResponse.json({ error: message, refunded: creditCost > 0 }, { status: 502 });
  }
}
