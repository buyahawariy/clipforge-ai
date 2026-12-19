"""SRT and styled ASS subtitle generation for FFmpeg burn-in."""

from __future__ import annotations

from pathlib import Path
from typing import Any


def format_srt_time(seconds: float) -> str:
    safe = max(0.0, seconds)
    hrs = int(safe // 3600)
    mins = int((safe % 3600) // 60)
    secs = int(safe % 60)
    ms = int(round((safe - int(safe)) * 1000))
    if ms == 1000:
        secs += 1
        ms = 0
    return f"{hrs:02d}:{mins:02d}:{secs:02d},{ms:03d}"


def format_ass_time(seconds: float) -> str:
    safe = max(0.0, seconds)
    hrs = int(safe // 3600)
    mins = int((safe % 3600) // 60)
    secs = int(safe % 60)
    cs = int(round((safe - int(safe)) * 100))
    if cs == 100:
        secs += 1
        cs = 0
    return f"{hrs}:{mins:02d}:{secs:02d}.{cs:02d}"


def _hex_to_ass_bgr(hex_color: str, fallback: str = "&H00FFFFFF") -> str:
    raw = (hex_color or "").strip().lstrip("#")
    if len(raw) != 6:
        return fallback
    r, g, b = raw[0:2], raw[2:4], raw[4:6]
    return f"&H00{b.upper()}{g.upper()}{r.upper()}"


def generate_srt(segments: list[dict[str, Any]], offset: float = 0.0, max_duration: float | None = None) -> str:
    lines: list[str] = []
    idx = 1
    for seg in sorted(segments, key=lambda s: float(s["start"])):
        start = float(seg["start"]) - offset
        end = float(seg["end"]) - offset
        if max_duration is not None:
            if end <= 0 or start >= max_duration:
                continue
            start = max(0.0, start)
            end = min(max_duration, end)
        text = str(seg.get("text", "")).strip()
        if not text or end <= start:
            continue
        lines.append(f"{idx}\n{format_srt_time(start)} --> {format_srt_time(end)}\n{text}\n")
        idx += 1
    return "\n".join(lines)


def write_ass_subtitles(
    segments: list[dict[str, Any]],
    dest: Path,
    *,
    width: int = 1080,
    height: int = 1920,
    offset: float = 0.0,
    duration: float | None = None,
    style: dict[str, Any] | None = None,
) -> Path:
    style = style or {}
    font_name = str(style.get("fontFamily") or "DejaVu Sans")
    font_size = int(style.get("fontSize") or (58 if height > width else 44))
    primary = _hex_to_ass_bgr(str(style.get("primaryColor") or "#FFFFFF"))
    highlight = _hex_to_ass_bgr(str(style.get("highlightColor") or "#FACC15"))
    outline = _hex_to_ass_bgr(str(style.get("outlineColor") or "#000000"), "&H00000000")
    uppercase = bool(style.get("uppercase", True))
    position = str(style.get("position") or "bottom").lower()
    preset = str(style.get("preset") or "bold-pop")

    alignment = 2 if position == "bottom" else 8 if position == "top" else 5
    margin_v = int(height * 0.12) if position != "center" else 0
    border_style = 3 if preset == "cinema-box" else 1
    outline_w = 4 if border_style == 1 else 2

    header = f"""[Script Info]
ScriptType: v4.00+
PlayResX: {width}
PlayResY: {height}
WrapStyle: 0
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Default,{font_name},{font_size},{highlight if preset == 'hormozi-yellow' else primary},{highlight},{outline},&H80000000,-1,0,0,0,100,100,0,0,{border_style},{outline_w},1,{alignment},60,60,{margin_v},1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
"""
    events: list[str] = []
    for seg in sorted(segments, key=lambda s: float(s["start"])):
        start = float(seg["start"]) - offset
        end = float(seg["end"]) - offset
        if duration is not None:
            if end <= 0 or start >= duration:
                continue
            start = max(0.0, start)
            end = min(duration, end)
        text = str(seg.get("text", "")).strip().replace("\n", " ")
        if not text or end <= start:
            continue
        if uppercase:
            text = text.upper()
        # Escape ASS braces
        text = text.replace("{", "(").replace("}", ")")
        events.append(
            f"Dialogue: 0,{format_ass_time(start)},{format_ass_time(end)},Default,,0,0,0,,{text}"
        )

    dest.parent.mkdir(parents=True, exist_ok=True)
    dest.write_text(header + "\n".join(events) + "\n", encoding="utf-8")
    return dest
