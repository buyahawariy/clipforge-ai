import { NextResponse } from "next/server";
import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { isPublicSupabaseConfigured } from "@/lib/config";
import { rebuildFullText } from "@/lib/srt";

const SegmentSchema = z.object({
  id: z.string().min(1),
  start: z.number().min(0),
  end: z.number().positive(),
  text: z.string(),
});

const SaveSubtitlesSchema = z.object({
  segments: z.array(SegmentSchema),
});

export async function GET(
  _request: Request,
  context: { params: Promise<{ videoId: string }> }
) {
  if (!isPublicSupabaseConfigured()) {
    return NextResponse.json({ error: "SUPABASE_NOT_CONFIGURED" }, { status: 503 });
  }
  const { videoId } = await context.params;
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase!.auth.getUser();
  if (!user) return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });

  const { data, error } = await supabase!
    .from("transcripts")
    .select("*")
    .eq("video_asset_id", videoId)
    .eq("user_id", user.id)
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 404 });
  return NextResponse.json({ transcript: data });
}

export async function PUT(
  request: Request,
  context: { params: Promise<{ videoId: string }> }
) {
  if (!isPublicSupabaseConfigured()) {
    return NextResponse.json({ error: "SUPABASE_NOT_CONFIGURED" }, { status: 503 });
  }
  const { videoId } = await context.params;
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase!.auth.getUser();
  if (!user) return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });

  const body = await request.json().catch(() => null);
  const parsed = SaveSubtitlesSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }

  for (const seg of parsed.data.segments) {
    if (seg.end <= seg.start) {
      return NextResponse.json(
        { error: `Segment "${seg.id}" has end time <= start time.` },
        { status: 400 }
      );
    }
  }

  const sorted = [...parsed.data.segments].sort((a, b) => a.start - b.start);
  const fullText = rebuildFullText(sorted);

  const { data, error } = await supabase!
    .from("transcripts")
    .update({
      segments: sorted,
      full_text: fullText,
      is_edited: true,
    })
    .eq("video_asset_id", videoId)
    .eq("user_id", user.id)
    .select()
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ transcript: data });
}
