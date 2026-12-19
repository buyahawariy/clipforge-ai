"""Strict timestamp anchoring to REAL transcript segments (never hallucinate or cut mid-sentence)."""

from __future__ import annotations

import json
import re
from typing import Any

SENTENCE_END_RE = re.compile(r"[.!?…][\"')]*$")


def _extract_json(raw: str) -> str:
    text = raw.strip()
    fence = re.search(r"```(?:json)?\s*([\s\S]*?)```", text, flags=re.IGNORECASE)
    if fence:
        return fence.group(1).strip()
    first = text.find("{")
    last = text.rfind("}")
    if first != -1 and last > first:
        return text[first : last + 1]
    return text


def anchor_clips_to_transcript(
    raw_llm_output: str,
    segments: list[dict[str, Any]],
    max_clips: int = 10,
) -> list[dict[str, Any]]:
    if not segments:
        return []

    parsed = json.loads(_extract_json(raw_llm_output))
    raw_clips = parsed.get("clips") or parsed.get("highlights") or []
    sorted_segs = sorted(segments, key=lambda s: float(s["start"]))
    id_to_idx = {str(s["id"]): idx for idx, s in enumerate(sorted_segs)}

    anchored: list[dict[str, Any]] = []
    seen_ranges: set[tuple[float, float]] = set()

    for item in raw_clips:
        start_idx = id_to_idx.get(str(item.get("start_segment_id", "")))
        end_idx = id_to_idx.get(str(item.get("end_segment_id", "")))

        if start_idx is None and isinstance(item.get("start"), (int, float)):
            target = float(item["start"])
            start_idx = min(
                range(len(sorted_segs)),
                key=lambda i: abs(float(sorted_segs[i]["start"]) - target),
            )
        if end_idx is None and isinstance(item.get("end"), (int, float)):
            target = float(item["end"])
            end_idx = min(
                range(len(sorted_segs)),
                key=lambda i: abs(float(sorted_segs[i]["end"]) - target),
            )

        if start_idx is None or end_idx is None:
            continue
        if end_idx < start_idx:
            start_idx, end_idx = end_idx, start_idx

        # Extend end forward if segment ends mid-sentence (within 95s limit)
        while (
            end_idx < len(sorted_segs) - 1
            and not SENTENCE_END_RE.search(str(sorted_segs[end_idx]["text"]).strip())
            and (float(sorted_segs[end_idx + 1]["end"]) - float(sorted_segs[start_idx]["start"])) <= 95.0
        ):
            end_idx += 1

        chosen = sorted_segs[start_idx : end_idx + 1]
        start_sec = round(float(chosen[0]["start"]), 3)
        end_sec = round(float(chosen[-1]["end"]), 3)
        if end_sec <= start_sec or (start_sec, end_sec) in seen_ranges:
            continue
        seen_ranges.add((start_sec, end_sec))

        excerpt = " ".join(str(s["text"]).strip() for s in chosen).strip()
        hook = str(item.get("hook") or "").strip() or str(chosen[0]["text"]).strip()
        ratio = str(item.get("suggested_aspect_ratio") or "9:16")
        if ratio not in ("9:16", "1:1", "16:9"):
            ratio = "9:16"

        anchored.append(
            {
                "title": str(item.get("title") or "Untitled Clip").strip()[:200],
                "start_seconds": start_sec,
                "end_seconds": end_sec,
                "excerpt": excerpt,
                "hook": hook,
                "caption": str(item.get("caption") or f"{item.get('title', '')} — {hook}").strip(),
                "reason": str(item.get("reason") or "Complete high-retention moment.").strip(),
                "viral_score": max(0, min(100, int(round(float(item.get("viral_score", 75)))))),
                "suggested_aspect_ratio": ratio,
            }
        )

    anchored.sort(key=lambda c: c["viral_score"], reverse=True)
    return anchored[:max_clips]
