import { Coins, RotateCcw, ShieldCheck } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getServerSetupStatus } from "@/lib/config";
import { DEMO_TRANSACTIONS } from "@/lib/demo-data";
import { DEFAULT_CREDIT_COSTS } from "@/lib/credits";
import { formatRelativeDate } from "@/lib/utils";
import type { CreditCostsConfig, CreditTransaction, RefundPolicyConfig } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function CreditsPage() {
  const setup = getServerSetupStatus();
  const demoMode = !setup.supabaseConfigured;

  let balance = 46;
  let transactions: CreditTransaction[] = DEMO_TRANSACTIONS;
  let costs: CreditCostsConfig = DEFAULT_CREDIT_COSTS;
  let refundPolicy: RefundPolicyConfig = { refund_on_failure: true, allow_manual_refund_requests: true };

  if (!demoMode) {
    const supabase = await createSupabaseServerClient();
    const {
      data: { user },
    } = await supabase!.auth.getUser();
    if (user) {
      const [{ data: profile }, { data: txs }, { data: settings }] = await Promise.all([
        supabase!.from("profiles").select("credit_balance").eq("id", user.id).single(),
        supabase!
          .from("credit_transactions")
          .select("*")
          .order("created_at", { ascending: false })
          .limit(100),
        supabase!.from("app_settings").select("key, value"),
      ]);
      balance = profile?.credit_balance ?? 0;
      transactions = txs ?? [];
      const map = new Map<string, unknown>((settings ?? []).map((r) => [r.key, r.value]));
      costs = (map.get("credit_costs") as CreditCostsConfig) ?? DEFAULT_CREDIT_COSTS;
      refundPolicy = (map.get("refund_policy") as RefundPolicyConfig) ?? refundPolicy;
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <div className="flex items-center gap-2">
          <h1 className="text-2xl font-bold tracking-tight">Credits &amp; Usage</h1>
          {demoMode && <Badge variant="warning">DEMO DATA</Badge>}
        </div>
        <p className="mt-1 text-sm text-muted-foreground">
          Idempotent append-only ledger — jobs are never charged twice, with automatic refund support on failure.
        </p>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Available Balance</CardDescription>
            <CardTitle className="flex items-center gap-2 text-3xl">
              <Coins className="h-6 w-6 text-amber-400" />
              <span className="tabular-nums">{balance}</span>
            </CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Refund on Failure</CardDescription>
            <CardTitle className="flex items-center gap-2 text-lg">
              <RotateCcw className="h-5 w-5 text-emerald-400" />
              {refundPolicy.refund_on_failure ? "Enabled (Automatic)" : "Disabled"}
            </CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Deduction Safety</CardDescription>
            <CardTitle className="flex items-center gap-2 text-lg">
              <ShieldCheck className="h-5 w-5 text-violet-400" />
              Row-Locked Idempotent
            </CardTitle>
          </CardHeader>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm">Current Credit Cost Matrix (from app_settings)</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-3 text-xs sm:grid-cols-3">
          <CostItem label="Transcription" value={`${costs.transcribe_per_minute} cr / min`} />
          <CostItem label="AI Clip Finder" value={`${costs.ai_clip_finder} cr / run`} />
          <CostItem label="MP4 Export" value={`${costs.export_clip_mp4} cr / export`} />
          <CostItem label="Luma ray-2" value={`${costs.animate_luma_ray_2_per_sec} cr / sec`} />
          <CostItem label="Luma ray-flash-2" value={`${costs.animate_luma_ray_flash_2_per_sec} cr / sec`} />
          <CostItem label="Runway Aleph 2" value={`${costs.animate_runway_per_sec} cr / sec`} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm">Transaction Ledger</CardTitle>
        </CardHeader>
        <CardContent className="overflow-x-auto p-0">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-border text-xs uppercase text-muted-foreground">
              <tr>
                <th className="px-4 py-3">Date</th>
                <th className="px-4 py-3">Type</th>
                <th className="px-4 py-3">Reason</th>
                <th className="px-4 py-3">Idempotency Key</th>
                <th className="px-4 py-3 text-right">Amount</th>
                <th className="px-4 py-3 text-right">Balance After</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {transactions.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-xs text-muted-foreground">
                    No credit transactions recorded yet.
                  </td>
                </tr>
              ) : (
                transactions.map((tx) => (
                  <tr key={tx.id}>
                    <td className="px-4 py-3 text-xs text-muted-foreground">
                      {formatRelativeDate(tx.created_at)}
                    </td>
                    <td className="px-4 py-3">
                      <Badge
                        variant={
                          tx.tx_type === "refund" || tx.tx_type === "grant"
                            ? "success"
                            : tx.tx_type === "deduct"
                              ? "secondary"
                              : "outline"
                        }
                      >
                        {tx.tx_type}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-xs">{tx.reason}</td>
                    <td className="px-4 py-3 font-mono text-[11px] text-muted-foreground">
                      {tx.idempotency_key}
                    </td>
                    <td
                      className={`px-4 py-3 text-right text-xs font-semibold tabular-nums ${
                        tx.amount > 0 ? "text-emerald-400" : "text-foreground"
                      }`}
                    >
                      {tx.amount > 0 ? `+${tx.amount}` : tx.amount}
                    </td>
                    <td className="px-4 py-3 text-right text-xs tabular-nums">
                      {tx.balance_after}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </CardContent>
      </Card>
    </div>
  );
}

function CostItem({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between rounded-lg border border-border bg-background/50 px-3 py-2">
      <span className="text-muted-foreground">{label}</span>
      <span className="font-semibold text-foreground">{value}</span>
    </div>
  );
}
