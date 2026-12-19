import { CheckCircle2, XCircle } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getServerSetupStatus } from "@/lib/config";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { DEFAULT_CREDIT_COSTS } from "@/lib/credits";
import { SettingsAdminClient } from "@/components/layout/settings-admin-client";
import type { CreditCostsConfig, RefundPolicyConfig } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const setup = getServerSetupStatus();
  const demoMode = !setup.supabaseConfigured;

  let isAdmin = false;
  let costs: CreditCostsConfig = DEFAULT_CREDIT_COSTS;
  let refund: RefundPolicyConfig = { refund_on_failure: true, allow_manual_refund_requests: true };

  if (!demoMode) {
    const supabase = await createSupabaseServerClient();
    const {
      data: { user },
    } = await supabase!.auth.getUser();
    if (user) {
      const [{ data: profile }, { data: settings }] = await Promise.all([
        supabase!.from("profiles").select("is_admin").eq("id", user.id).single(),
        supabase!.from("app_settings").select("key, value"),
      ]);
      isAdmin = Boolean(profile?.is_admin);
      const map = new Map<string, unknown>((settings ?? []).map((r) => [r.key, r.value]));
      costs = (map.get("credit_costs") as CreditCostsConfig) ?? DEFAULT_CREDIT_COSTS;
      refund = (map.get("refund_policy") as RefundPolicyConfig) ?? refund;
    }
  }

  const envRows = [
    {
      name: "Supabase Public Auth & Storage",
      vars: "NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY",
      ready: setup.supabaseConfigured,
    },
    {
      name: "Supabase Service Role (Server/Worker)",
      vars: "SUPABASE_SERVICE_ROLE_KEY",
      ready: setup.supabaseAdminConfigured,
    },
    {
      name: "LLM Clip Selection Provider",
      vars: "GEMINI_API_KEY or (LLM_BASE_URL + LLM_API_KEY)",
      ready: setup.llmConfigured,
      note: setup.llmConfigured ? `Active: ${setup.llmProvider}` : undefined,
    },
    {
      name: "Luma Modify Video (Primary Animation)",
      vars: "LUMA_API_KEY, LUMA_WEBHOOK_SECRET (optional)",
      ready: setup.lumaConfigured,
    },
    {
      name: "Runway video_to_video (Secondary Adapter)",
      vars: "RUNWAY_API_KEY",
      ready: setup.runwayConfigured,
    },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Settings &amp; Provider Setup</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Environment variable checks (server-side only — keys are never exposed to the browser).
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Integration Status</CardTitle>
          <CardDescription>
            Copy <code>.env.example</code> to <code>.env.local</code> for local dev or configure secrets in Cloudflare Dashboard.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-2.5">
          {envRows.map((row) => (
            <div
              key={row.name}
              className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-background/50 px-4 py-3"
            >
              <div>
                <p className="text-sm font-medium">{row.name}</p>
                <p className="font-mono text-[11px] text-muted-foreground">
                  {row.vars}
                  {row.note ? ` · ${row.note}` : ""}
                </p>
              </div>
              <Badge variant={row.ready ? "success" : "warning"}>
                {row.ready ? <CheckCircle2 className="h-3 w-3" /> : <XCircle className="h-3 w-3" />}
                {row.ready ? "Configured" : "Missing"}
              </Badge>
            </div>
          ))}
        </CardContent>
      </Card>

      <SettingsAdminClient
        isAdmin={isAdmin}
        demoMode={demoMode}
        initialCosts={costs}
        initialRefund={refund}
      />
    </div>
  );
}
