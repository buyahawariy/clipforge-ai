import { NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

/**
 * Luma Dream Machine Modify Video Webhook Callback Handler.
 * Triggered asynchronously when callback_url is passed in submit().
 */
export async function POST(request: Request) {
  const expectedSecret = process.env.LUMA_WEBHOOK_SECRET?.trim();
  if (expectedSecret) {
    const url = new URL(request.url);
    const token = url.searchParams.get("token");
    if (token !== expectedSecret) {
      return NextResponse.json({ error: "Invalid webhook token" }, { status: 401 });
    }
  }

  const admin = createSupabaseAdminClient();
  if (!admin) {
    return NextResponse.json({ error: "SUPABASE_SERVICE_ROLE_KEY_MISSING" }, { status: 503 });
  }

  const body = (await request.json().catch(() => null)) as {
    id?: string;
    state?: string;
    failure_reason?: string | null;
    assets?: { video?: string | null } | null;
  } | null;

  if (!body?.id) {
    return NextResponse.json({ error: "Missing generation id" }, { status: 400 });
  }

  const { data: job } = await admin
    .from("animation_jobs")
    .select("*")
    .eq("provider", "luma")
    .eq("provider_job_id", body.id)
    .single();

  if (!job) {
    return NextResponse.json({ ok: true, ignored: true });
  }

  const mappedStatus =
    body.state === "completed"
      ? "completed"
      : body.state === "failed"
        ? "failed"
        : body.state === "dreaming"
          ? "processing"
          : "queued";

  const progress =
    mappedStatus === "completed" ? 100 : mappedStatus === "processing" ? 60 : mappedStatus === "failed" ? 0 : 10;

  await admin
    .from("animation_jobs")
    .update({
      status: mappedStatus,
      progress,
      output_url: body.assets?.video ?? job.output_url,
      error_message: body.failure_reason ?? job.error_message,
      raw_response: body as unknown as Record<string, unknown>,
      completed_at: mappedStatus === "completed" ? new Date().toISOString() : job.completed_at,
    })
    .eq("id", job.id);

  if (mappedStatus === "failed" && job.credit_tx_id) {
    const { data: origTx } = await admin
      .from("credit_transactions")
      .select("idempotency_key")
      .eq("id", job.credit_tx_id)
      .single();
    if (origTx?.idempotency_key) {
      await admin.rpc("refund_credits", {
        p_user_id: job.user_id,
        p_original_idempotency_key: origTx.idempotency_key,
        p_reason: "Auto-refund: Luma webhook reported failure",
      });
    }
  }

  return NextResponse.json({ ok: true, status: mappedStatus });
}
