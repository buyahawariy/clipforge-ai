import Link from "next/link";
import { AlertTriangle, CheckCircle2, Settings } from "lucide-react";
import { Alert } from "@/components/ui/primitives";
import { Badge } from "@/components/ui/badge";
import type { AppSetupStatus } from "@/lib/config";

export function SetupBanner({ status }: { status: AppSetupStatus }) {
  const allReady =
    status.supabaseConfigured &&
    status.supabaseAdminConfigured &&
    status.llmConfigured &&
    status.lumaConfigured;

  if (allReady) return null;

  const missing = [...status.missingClientKeys, ...status.missingServerKeys];

  return (
    <Alert variant="warning" className="mb-5 justify-between gap-4">
      <div className="flex items-start gap-3">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
        <div>
          <p className="font-medium text-amber-200">
            Setup incomplete — showing clearly labeled demo data where keys are missing
          </p>
          <p className="mt-1 text-xs text-amber-100/80">
            No backend or third-party AI call will fake success. Configure these environment
            variables to enable real execution:{" "}
            <span className="font-mono text-amber-200">{missing.join(", ")}</span>
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            <StatusPill label="Supabase" ok={status.supabaseConfigured && status.supabaseAdminConfigured} />
            <StatusPill label={`LLM (${status.llmProvider})`} ok={status.llmConfigured} />
            <StatusPill label="Luma Modify Video" ok={status.lumaConfigured} />
            <StatusPill label="Runway (Optional)" ok={status.runwayConfigured} />
          </div>
        </div>
      </div>
      <Link
        href="/settings"
        className="inline-flex shrink-0 items-center gap-1 rounded-md border border-amber-400/40 px-3 py-1.5 text-xs font-medium text-amber-200 hover:bg-amber-400/10"
      >
        <Settings className="h-3.5 w-3.5" />
        Setup Guide
      </Link>
    </Alert>
  );
}

function StatusPill({ label, ok }: { label: string; ok: boolean }) {
  return (
    <Badge variant={ok ? "success" : "outline"} className="text-[11px]">
      {ok && <CheckCircle2 className="h-3 w-3" />}
      {label}: {ok ? "Ready" : "Missing key"}
    </Badge>
  );
}
