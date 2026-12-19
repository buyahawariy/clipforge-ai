import Link from "next/link";
import { Download } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { StatusBadge, EmptyState } from "@/components/layout/status-badge";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getServerSetupStatus } from "@/lib/config";
import { DEMO_EXPORTS } from "@/lib/demo-data";
import { formatBytes, formatDuration, formatRelativeDate } from "@/lib/utils";
import type { ExportJob } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function ExportsPage() {
  const setup = getServerSetupStatus();
  const demoMode = !setup.supabaseConfigured;
  let exportsList: ExportJob[] = DEMO_EXPORTS;

  if (!demoMode) {
    const supabase = await createSupabaseServerClient();
    const admin = createSupabaseAdminClient();
    const { data } = await supabase!
      .from("export_jobs")
      .select("*, clips(title)")
      .order("created_at", { ascending: false })
      .limit(50);

    exportsList = await Promise.all(
      (data ?? []).map(async (row) => {
        let downloadUrl: string | null = null;
        if (admin && row.output_storage_path) {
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
  }

  return (
    <div className="space-y-6">
      <div>
        <div className="flex items-center gap-2">
          <h1 className="text-2xl font-bold tracking-tight">Export History</h1>
          {demoMode && <Badge variant="warning">DEMO DATA</Badge>}
        </div>
        <p className="mt-1 text-sm text-muted-foreground">
          All MP4 renders processed by the standalone Python FFmpeg worker.
        </p>
      </div>

      {exportsList.length === 0 ? (
        <EmptyState
          icon={<Download className="h-5 w-5" />}
          title="No exports yet"
          description="Open AI Clip Finder, pick a clip, customize framing & captions, and click Export MP4."
          action={
            <Link href="/clip-finder">
              <Button variant="outline">Go to AI Clip Finder</Button>
            </Link>
          }
        />
      ) : (
        <Card>
          <CardContent className="overflow-x-auto p-0">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-border text-xs uppercase text-muted-foreground">
                <tr>
                  <th className="px-4 py-3">Clip / Export</th>
                  <th className="px-4 py-3">Format</th>
                  <th className="px-4 py-3">Duration</th>
                  <th className="px-4 py-3">Size</th>
                  <th className="px-4 py-3">Credits</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Created</th>
                  <th className="px-4 py-3 text-right">Download</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {exportsList.map((e) => (
                  <tr key={e.id} className="hover:bg-secondary/30">
                    <td className="px-4 py-3 font-medium">
                      {e.clip_title ?? `${e.export_type.toUpperCase()} export`}
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant="outline">
                        {e.export_type.toUpperCase()} · {e.aspect_ratio}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-xs text-muted-foreground">
                      {formatDuration(e.duration_seconds)}
                    </td>
                    <td className="px-4 py-3 text-xs text-muted-foreground">
                      {formatBytes(e.output_size_bytes)}
                    </td>
                    <td className="px-4 py-3 text-xs tabular-nums">{e.credit_cost} cr</td>
                    <td className="px-4 py-3">
                      <StatusBadge status={e.status} />
                    </td>
                    <td className="px-4 py-3 text-xs text-muted-foreground">
                      {formatRelativeDate(e.created_at)}
                    </td>
                    <td className="px-4 py-3 text-right">
                      {e.download_url ? (
                        <a href={e.download_url} target="_blank" rel="noreferrer">
                          <Button size="sm" variant="outline">
                            <Download className="h-3.5 w-3.5" />
                            MP4
                          </Button>
                        </a>
                      ) : (
                        <span className="text-xs text-muted-foreground">
                          {demoMode ? "Demo only" : e.error_message ? "Failed" : "Pending"}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
