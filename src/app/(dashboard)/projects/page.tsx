import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getServerSetupStatus } from "@/lib/config";
import { DEMO_PROJECTS, DEMO_VIDEOS } from "@/lib/demo-data";
import { ProjectsClient } from "@/components/upload/projects-client";

export const dynamic = "force-dynamic";

export default async function ProjectsPage() {
  const setup = getServerSetupStatus();
  const demoMode = !setup.supabaseConfigured;

  if (demoMode) {
    const demoWithAssets = DEMO_PROJECTS.map((p) => ({
      ...p,
      video_assets: DEMO_VIDEOS.filter((v) => v.project_id === p.id),
    }));
    return (
      <ProjectsClient
        initialProjects={demoWithAssets}
        supabaseConfigured={false}
        demoMode={true}
      />
    );
  }

  const supabase = await createSupabaseServerClient();
  const { data } = await supabase!
    .from("projects")
    .select("*, video_assets(*)")
    .order("created_at", { ascending: false });

  return (
    <ProjectsClient
      initialProjects={data ?? []}
      supabaseConfigured={true}
      demoMode={false}
    />
  );
}
