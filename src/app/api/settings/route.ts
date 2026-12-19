import { NextResponse } from "next/server";
import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { isPublicSupabaseConfigured } from "@/lib/config";

const AdminSettingSchema = z.object({
  key: z.enum(["credit_costs", "refund_policy", "upload_limits"]),
  value: z.record(z.unknown()),
});

export async function PATCH(request: Request) {
  if (!isPublicSupabaseConfigured()) {
    return NextResponse.json({ error: "SUPABASE_NOT_CONFIGURED" }, { status: 503 });
  }
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase!.auth.getUser();
  if (!user) return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });

  const { data: profile } = await supabase!
    .from("profiles")
    .select("is_admin")
    .eq("id", user.id)
    .single();

  if (!profile?.is_admin) {
    return NextResponse.json(
      { error: "FORBIDDEN: Only admin accounts can modify app_settings." },
      { status: 403 }
    );
  }

  const body = await request.json().catch(() => null);
  const parsed = AdminSettingSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }

  const { data, error } = await supabase!
    .from("app_settings")
    .update({
      value: parsed.data.value,
      updated_by: user.id,
    })
    .eq("key", parsed.data.key)
    .select()
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ setting: data });
}
