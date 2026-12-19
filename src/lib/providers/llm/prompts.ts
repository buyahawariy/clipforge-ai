import { z } from "zod";
import type { TranscriptSegment } from "@/lib/types";
import type { ClipCandidate } from "../types";

/**
 * Virality prompt framework adapted from Anil-matcha/AI-Youtube-Shorts-Generator (MIT).
 * Strictly enforces using ONLY real transcript segment IDs / timestamps so the LLM
 * never hallucinates timestamps or cuts mid-sentence.
 */
export const CLIP_SELECTION_SYSTEM_PROMPT = `You are an elite short-form video editor and viral content strategist.
Analyze the provided timestamped transcript segments and select 5 to 10 high-retention standalone clips suitable for TikTok, Instagram Reels, and YouTube Shorts.

Evaluate moments using these virality criteria:
- Hook Moments: Immediate scroll-stopping opening lines.
- Emotional Peaks: High energy, surprise, humor, empathy, or strong stakes.
- Opinion Bombs: Contrarian or bold statements that spark comments.
- Revelations & Insights: Actionable "aha!" moments with clear takeaways.
- Conflict & Tension: Stories with setup, friction, and payoff.
- Quotables: Crisp, memorable phrasing viewers want to share or save.

STRICT RULES:
1. NEVER invent timestamps. Every clip MUST start at the exact start of an existing segment ID (start_segment_id) and end at the exact end of an existing segment ID (end_segment_id).
2. NEVER cut mid-sentence. Only include complete thoughts that make sense standalone.
3. Aim for 15 to 90 seconds per clip unless the transcript itself is shorter.
4. Avoid heavy overlap between clips.
5. Output ONLY valid JSON matching the schema below — no markdown fences or commentary.

JSON SCHEMA:
{
  "clips": [
    {
      "title": "Catchy CTR title (max 80 chars)",
      "start_segment_id": "exact segment id from input",
      "end_segment_id": "exact segment id from input",
      "hook": "Exact opening hook line from the clip",
      "caption": "Short social post caption (1-2 sentences)",
      "reason": "Why this moment retains viewers and deserves a high score",
      "viral_score": 88,
      "suggested_aspect_ratio": "9:16"
    }
  ]
}`;

const RawClipSchema = z.object({
  title: z.string().min(2).max(160),
  start_segment_id: z.string().optional(),
  end_segment_id: z.string().optional(),
  start: z.number().optional(),
  end: z.number().optional(),
  hook: z.string().default(""),
  caption: z.string().default(""),
  reason: z.string().default(""),
  viral_score: z.number().min(0).max(100).default(70),
  suggested_aspect_ratio: z.enum(["9:16", "1:1", "16:9"]).default("9:16"),
});

const RawResponseSchema = z.object({
  clips: z.array(RawClipSchema).min(1),
});

export function buildClipSelectionUserPrompt(params: {
  segments: TranscriptSegment[];
  minClips?: number;
  maxClips?: number;
  videoTitle?: string;
}): string {
  const minClips = params.minClips ?? 5;
  const maxClips = params.maxClips ?? 10;
  const lines = params.segments.map(
    (seg) => `[id=${seg.id} | ${seg.start.toFixed(2)}s -> ${seg.end.toFixed(2)}s] ${seg.text.trim()}`
  );

  return [
    params.videoTitle ? `Video Title: ${params.videoTitle}` : null,
    `Target clip count: ${minClips} to ${maxClips} clips (fewer is OK only if the transcript is very short).`,
    `Total transcript segments: ${params.segments.length}.`,
    "",
    "TRANSCRIPT SEGMENTS:",
    lines.join("\n"),
  ]
    .filter(Boolean)
    .join("\n");
}

function extractJsonObject(raw: string): string {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced) return fenced[1].trim();
  const firstBrace = trimmed.indexOf("{");
  const lastBrace = trimmed.lastIndexOf("}");
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    return trimmed.slice(firstBrace, lastBrace + 1);
  }
  return trimmed;
}

/**
 * Anchors every LLM-returned clip strictly to REAL transcript segments.
 * Prevents hallucinated timestamps and mid-sentence cuts.
 */
export function parseAndAnchorClips(
  rawText: string,
  segments: TranscriptSegment[],
  maxClips = 10
): ClipCandidate[] {
  if (segments.length === 0) return [];

  const parsedJson = JSON.parse(extractJsonObject(rawText));
  const validated = RawResponseSchema.parse(parsedJson);

  const sortedSegments = [...segments].sort((a, b) => a.start - b.start);
  const byId = new Map<string, number>();
  sortedSegments.forEach((seg, idx) => byId.set(seg.id, idx));

  const anchored: ClipCandidate[] = [];

  for (const item of validated.clips) {
    let startIdx: number | undefined;
    let endIdx: number | undefined;

    if (item.start_segment_id && byId.has(item.start_segment_id)) {
      startIdx = byId.get(item.start_segment_id);
    }
    if (item.end_segment_id && byId.has(item.end_segment_id)) {
      endIdx = byId.get(item.end_segment_id);
    }

    // Fallback: snap numeric timestamps to nearest real segment start/end
    if (startIdx === undefined && typeof item.start === "number") {
      let bestIdx = 0;
      let bestDist = Infinity;
      sortedSegments.forEach((seg, idx) => {
        const d = Math.abs(seg.start - item.start!);
        if (d < bestDist) {
          bestDist = d;
          bestIdx = idx;
        }
      });
      startIdx = bestIdx;
    }
    if (endIdx === undefined && typeof item.end === "number") {
      let bestIdx = startIdx ?? 0;
      let bestDist = Infinity;
      sortedSegments.forEach((seg, idx) => {
        const d = Math.abs(seg.end - item.end!);
        if (d < bestDist) {
          bestDist = d;
          bestIdx = idx;
        }
      });
      endIdx = bestIdx;
    }

    if (startIdx === undefined || endIdx === undefined) continue;
    if (endIdx < startIdx) [startIdx, endIdx] = [endIdx, startIdx];

    // Extend end forward if segment ends mid-sentence (no terminal punctuation)
    while (
      endIdx < sortedSegments.length - 1 &&
      !/[.!?…]["')]*$/.test(sortedSegments[endIdx].text.trim()) &&
      sortedSegments[endIdx + 1].end - sortedSegments[startIdx].start <= 95
    ) {
      endIdx += 1;
    }

    const slice = sortedSegments.slice(startIdx, endIdx + 1);
    const startSec = Number(slice[0].start.toFixed(3));
    const endSec = Number(slice[slice.length - 1].end.toFixed(3));
    if (endSec <= startSec) continue;

    const excerpt = slice.map((s) => s.text.trim()).join(" ");
    const hook = item.hook.trim() || slice[0].text.trim();

    anchored.push({
      title: item.title.trim(),
      start_seconds: startSec,
      end_seconds: endSec,
      excerpt,
      hook,
      caption: item.caption.trim() || `${item.title.trim()} — ${hook}`,
      reason: item.reason.trim() || "Strong standalone hook and complete narrative arc.",
      viral_score: Math.round(item.viral_score),
      suggested_aspect_ratio: item.suggested_aspect_ratio,
    });
  }

  // Deduplicate exact ranges and sort by viral_score descending
  const seen = new Set<string>();
  return anchored
    .filter((c) => {
      const key = `${c.start_seconds}-${c.end_seconds}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .sort((a, b) => b.viral_score - a.viral_score)
    .slice(0, maxClips);
}
