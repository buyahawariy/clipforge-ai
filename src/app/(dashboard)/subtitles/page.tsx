import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getServerSetupStatus } from "@/lib/config";
import { DEMO_TRANSCRIPT, DEMO_VIDEOS } from "@/lib/demo-data";
import { SubtitleStudioClient } from "@/components/subtitles/subtitle-studio-client";

export const dynamic = "force-dynamic";

export default async function SubtitlesPage() {
  const setup = getServerSetupStatus();
  const demoMode = !setup.supabaseConfigured;

  if (demoMode) {
    return (
      <SubtitleStudioClient
        transcripts={[{ ...DEMO_TRANSCRIPT, filename: DEMO_VIDEOS[0].original_filename }]}
        demoMode={true}
      />
    );
  }

  const supabase = await createSupabaseServerClient();
  const { data } = await supabase!
    .from("transcripts")
    .select("*, video_assets(original_filename)")
    .order("created_at", { ascending: false });

  const enriched = (data ?? []).map((t) => ({
    ...t,
    filename: (t.video_assets as { original_filename?: string } | null)?.original_filename,
  }));

  return <SubtitleStudioClient transcripts={enriched} demoMode={false} />;
}
