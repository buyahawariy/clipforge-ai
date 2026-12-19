import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { isPublicSupabaseConfigured } from "@/lib/config";
import { getAnimationProvider } from "@/lib/providers/animation";
import type { AnimationProviderId } from "@/lib/types";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  if (!isPublicSupabaseConfigured()) {
    return NextResponse.json({ error: "SUPABASE_NOT_CONFIGURED" }, { status: 503 });
  }
  const { id } = await context.params;
  const supabase = await createSupabaseServerClient();
  const admin = createSupabaseAdminClient();
  const {
    data: { user },
  } = await supabase!.auth.getUser();
  if (!user) return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });

  const { data: job, error } = await supabase!
    .from("animation_jobs")
    .select("*")
    .eq("id", id)
    .eq("user_id", user.id)
    .single();
  if (error || !job) return NextResponse.json({ error: "Animation job not found" }, { status: 404 });

  // If still queued/processing and we have a provider_job_id, poll real upstream status
  if (
    admin &&
    job.provider_job_id &&
    (job.status === "queued" || job.status === "processing")
  ) {
    const provider = getAnimationProvider(job.provider as AnimationProviderId);
    if (provider.isConfigured()) {
      try {
        const statusRes = await provider.getStatus(job.provider_job_id);
        const updatePayload: Record<string, unknown> = {
          status: statusRes.status,
          progress: statusRes.progress,
          output_url: statusRes.outputUrl ?? job.output_url,
          error_message: statusRes.errorMessage ?? job.error_message,
          raw_response: statusRes.raw,
        };
        if (statusRes.status === "completed") {
          updatePayload.completed_at = new Date().toISOString();
        }
        const { data: updated } = await admin
          .from("animation_jobs")
          .update(updatePayload)
          .eq("id", job.id)
          .select()
          .single();

        if (statusRes.status === "failed" && job.credit_tx_id) {
          const { data: origTx } = await admin
            .from("credit_transactions")
            .select("idempotency_key")
            .eq("id", job.credit_tx_id)
            .single();
          if (origTx?.idempotency_key) {
            await admin.rpc("refund_credits", {
              p_user_id: user.id,
              p_original_idempotency_key: origTx.idempotency_key,
              p_reason: `Auto-refund: ${job.provider} animation failed`,
            });
          }
        }

        return NextResponse.json({ job: updated ?? job });
      } catch (err) {
        return NextResponse.json({
          job,
          pollWarning: err instanceof Error ? err.message : "Failed to poll provider status",
        });
      }
    }
  }

  return NextResponse.json({ job });
}
