import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { isPublicSupabaseConfigured } from "@/lib/config";
import { DEFAULT_CREDIT_COSTS } from "@/lib/credits";

export const dynamic = "force-dynamic";

export async function GET() {
  if (!isPublicSupabaseConfigured()) {
    return NextResponse.json({ error: "SUPABASE_NOT_CONFIGURED" }, { status: 503 });
  }
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase!.auth.getUser();
  if (!user) return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });

  const [{ data: profile }, { data: transactions }, { data: settings }] = await Promise.all([
    supabase!.from("profiles").select("credit_balance, is_admin").eq("id", user.id).single(),
    supabase!
      .from("credit_transactions")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(100),
    supabase!.from("app_settings").select("key, value"),
  ]);

  const map = new Map<string, unknown>((settings ?? []).map((r) => [r.key, r.value]));

  return NextResponse.json({
    balance: profile?.credit_balance ?? 0,
    isAdmin: profile?.is_admin ?? false,
    transactions: transactions ?? [],
    creditCosts: map.get("credit_costs") ?? DEFAULT_CREDIT_COSTS,
    refundPolicy: map.get("refund_policy") ?? { refund_on_failure: true },
  });
}
