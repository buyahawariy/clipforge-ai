import { NextResponse } from "next/server";
import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { isPublicSupabaseConfigured } from "@/lib/config";

const UpdateClipSchema = z.object({
  title: z.string().trim().min(1).max(200).optional(),
  start_seconds: z.number().min(0).optional(),
  end_seconds: z.number().positive().optional(),
  aspect_ratio: z.enum(["9:16", "1:1", "16:9"]).optional(),
  crop_mode: z.enum(["auto_face", "center", "left", "right", "manual"]).optional(),
  crop_x: z.number().min(0).max(1).optional(),
  crop_y: z.number().min(0).max(1).optional(),
  burn_subtitles: z.boolean().optional(),
  subtitle_style: z.record(z.unknown()).optional(),
  watermark_enabled: z.boolean().optional(),
  watermark_text: z.string().max(64).nullable().optional(),
  watermark_position: z.enum(["top_left", "top_right", "bottom_left", "bottom_right"]).optional(),
  caption: z.string().max(1000).optional(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  if (!isPublicSupabaseConfigured()) {
    return NextResponse.json({ error: "SUPABASE_NOT_CONFIGURED" }, { status: 503 });
  }
  const { id } = await context.params;
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase!.auth.getUser();
  if (!user) return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });

  const body = await request.json().catch(() => null);
  const parsed = UpdateClipSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }

  const { data: existing } = await supabase!
    .from("clips")
    .select("start_seconds, end_seconds")
    .eq("id", id)
    .eq("user_id", user.id)
    .single();
  if (!existing) return NextResponse.json({ error: "Clip not found" }, { status: 404 });

  const nextStart = parsed.data.start_seconds ?? Number(existing.start_seconds);
  const nextEnd = parsed.data.end_seconds ?? Number(existing.end_seconds);
  if (nextEnd <= nextStart) {
    return NextResponse.json(
      { error: "end_seconds must be strictly greater than start_seconds." },
      { status: 400 }
    );
  }

  const { data, error } = await supabase!
    .from("clips")
    .update(parsed.data)
    .eq("id", id)
    .eq("user_id", user.id)
    .select()
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ clip: data });
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  if (!isPublicSupabaseConfigured()) {
    return NextResponse.json({ error: "SUPABASE_NOT_CONFIGURED" }, { status: 503 });
  }
  const { id } = await context.params;
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase!.auth.getUser();
  if (!user) return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });

  const { error } = await supabase!
    .from("clips")
    .delete()
    .eq("id", id)
    .eq("user_id", user.id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
