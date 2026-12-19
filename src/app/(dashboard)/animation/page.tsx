import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getServerSetupStatus } from "@/lib/config";
import { DEMO_ANIMATIONS, DEMO_CLIPS, DEMO_VIDEOS } from "@/lib/demo-data";
import { DEFAULT_CREDIT_COSTS } from "@/lib/credits";
import { AnimationStudioClient } from "@/components/animation/animation-studio-client";
import type { CreditCostsConfig } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function AnimationPage() {
  const setup = getServerSetupStatus();
  const demoMode = !setup.supabaseConfigured;

  if (demoMode) {
    return (
      <AnimationStudioClient
        initialVideos={DEMO_VIDEOS}
        initialClips={DEMO_CLIPS}
        initialJobs={DEMO_ANIMATIONS}
        demoMode={true}
        lumaConfigured={setup.lumaConfigured}
        runwayConfigured={setup.runwayConfigured}
        creditCosts={DEFAULT_CREDIT_COSTS}
      />
    );
  }

  const supabase = await createSupabaseServerClient();
  const admin = createSupabaseAdminClient();

  const [{ data: videos }, { data: clips }, { data: jobs }, { data: costRow }] = await Promise.all([
    supabase!.from("video_assets").select("*").order("created_at", { ascending: false }),
    supabase!.from("clips").select("*").order("created_at", { ascending: false }),
    supabase!.from("animation_jobs").select("*").order("created_at", { ascending: false }).limit(30),
    supabase!.from("app_settings").select("value").eq("key", "credit_costs").single(),
  ]);

  const enrichedVideos = await Promise.all(
    (videos ?? []).map(async (v) => {
      if (!admin || !v.storage_path) return v;
      const { data: signed } = await admin.storage.from("videos").createSignedUrl(v.storage_path, 3600);
      return { ...v, signed_url: signed?.signedUrl ?? null };
    })
  );

  return (
    <AnimationStudioClient
      initialVideos={enrichedVideos}
      initialClips={clips ?? []}
      initialJobs={jobs ?? []}
      demoMode={false}
      lumaConfigured={setup.lumaConfigured}
      runwayConfigured={setup.runwayConfigured}
      creditCosts={(costRow?.value as CreditCostsConfig | null) ?? DEFAULT_CREDIT_COSTS}
    />
  );
}
