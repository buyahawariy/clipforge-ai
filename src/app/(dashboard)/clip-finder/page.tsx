import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getServerSetupStatus } from "@/lib/config";
import { DEMO_CLIPS, DEMO_VIDEOS } from "@/lib/demo-data";
import { DEFAULT_CREDIT_COSTS } from "@/lib/credits";
import { ClipFinderClient } from "@/components/clips/clip-finder-client";
import type { CreditCostsConfig } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function ClipFinderPage() {
  const setup = getServerSetupStatus();
  const demoMode = !setup.supabaseConfigured;

  if (demoMode) {
    return (
      <ClipFinderClient
        initialVideos={DEMO_VIDEOS}
        initialClips={DEMO_CLIPS}
        demoMode={true}
        llmConfigured={setup.llmConfigured}
        clipFinderCost={DEFAULT_CREDIT_COSTS.ai_clip_finder}
        exportCreditCost={DEFAULT_CREDIT_COSTS.export_clip_mp4}
      />
    );
  }

  const supabase = await createSupabaseServerClient();
  const [{ data: videos }, { data: clips }, { data: costRow }] = await Promise.all([
    supabase!.from("video_assets").select("*").order("created_at", { ascending: false }),
    supabase!.from("clips").select("*").order("viral_score", { ascending: false }),
    supabase!.from("app_settings").select("value").eq("key", "credit_costs").single(),
  ]);

  const costs = (costRow?.value as CreditCostsConfig | null) ?? DEFAULT_CREDIT_COSTS;

  return (
    <ClipFinderClient
      initialVideos={videos ?? []}
      initialClips={clips ?? []}
      demoMode={false}
      llmConfigured={setup.llmConfigured}
      clipFinderCost={costs.ai_clip_finder}
      exportCreditCost={costs.export_clip_mp4}
    />
  );
}
