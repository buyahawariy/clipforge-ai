"use client";

import { useState } from "react";
import { AlertTriangle, CheckCircle2, Loader2, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Label } from "@/components/ui/input";
import { Alert, Switch } from "@/components/ui/primitives";
import type { CreditCostsConfig, RefundPolicyConfig } from "@/lib/types";

export function SettingsAdminClient({
  isAdmin,
  demoMode,
  initialCosts,
  initialRefund,
}: {
  isAdmin: boolean;
  demoMode: boolean;
  initialCosts: CreditCostsConfig;
  initialRefund: RefundPolicyConfig;
}) {
  const [costs, setCosts] = useState<CreditCostsConfig>(initialCosts);
  const [refund, setRefund] = useState<RefundPolicyConfig>(initialRefund);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ type: "success" | "error"; text: string } | null>(null);

  async function saveSetting(key: "credit_costs" | "refund_policy", value: Record<string, unknown>) {
    setMsg(null);
    if (demoMode || !isAdmin) {
      setMsg({
        type: "error",
        text: "Only signed-in admin users (profiles.is_admin = true) can save app_settings.",
      });
      return;
    }

    setSaving(true);
    try {
      const res = await fetch("/api/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ key, value }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Failed to update settings.");
      setMsg({ type: "success", text: `Updated ${key} successfully.` });
    } catch (err) {
      setMsg({ type: "error", text: err instanceof Error ? err.message : "Update failed." });
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Admin Cost &amp; Refund Configuration</CardTitle>
        <CardDescription>
          {isAdmin
            ? "You have admin access to update live credit costs and refund rules."
            : "Read-only for standard users. Run `update profiles set is_admin = true` in Supabase SQL Editor to enable editing."}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        {msg && (
          <Alert variant={msg.type === "error" ? "destructive" : "success"}>
            {msg.type === "error" ? (
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            ) : (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
            )}
            <span className="text-xs">{msg.text}</span>
          </Alert>
        )}

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {(
            [
              ["signup_bonus_credits", "Signup Bonus"],
              ["transcribe_per_minute", "Transcribe / min"],
              ["ai_clip_finder", "AI Clip Finder"],
              ["export_clip_mp4", "Export MP4"],
              ["animate_luma_ray_2_per_sec", "Luma ray-2 / sec"],
              ["animate_luma_ray_flash_2_per_sec", "Luma ray-flash-2 / sec"],
            ] as Array<[keyof CreditCostsConfig, string]>
          ).map(([field, label]) => (
            <div key={field} className="space-y-1.5">
              <Label>{label}</Label>
              <Input
                type="number"
                min={0}
                disabled={!isAdmin || demoMode}
                value={costs[field]}
                onChange={(e) =>
                  setCosts((prev) => ({ ...prev, [field]: Math.max(0, Number(e.target.value)) }))
                }
              />
            </div>
          ))}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-background/50 p-3">
          <div>
            <p className="text-sm font-medium">Auto-refund credits on job failure</p>
            <p className="text-xs text-muted-foreground">
              Honored by both `fail_job_with_retry()` RPC and animation failure handlers.
            </p>
          </div>
          <Switch
            checked={refund.refund_on_failure}
            disabled={!isAdmin || demoMode}
            onCheckedChange={(v) => setRefund((p) => ({ ...p, refund_on_failure: v }))}
          />
        </div>

        <div className="flex flex-wrap justify-end gap-2">
          <Button
            variant="outline"
            disabled={!isAdmin || demoMode || saving}
            onClick={() => saveSetting("refund_policy", refund as unknown as Record<string, unknown>)}
          >
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            Save Refund Policy
          </Button>
          <Button
            disabled={!isAdmin || demoMode || saving}
            onClick={() => saveSetting("credit_costs", costs as unknown as Record<string, unknown>)}
          >
            <Save className="h-4 w-4" />
            Save Credit Costs
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
