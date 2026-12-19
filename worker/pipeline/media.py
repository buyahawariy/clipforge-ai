"""FFmpeg media utilities: probe, audio extraction, thumbnailing, clip export & burn-in."""

from __future__ import annotations

import json
import subprocess
from pathlib import Path
from typing import Any

from pipeline.reframer import ASPECT_DIMENSIONS, compute_crop_box


def _run(cmd: list[str]) -> subprocess.CompletedProcess[str]:
    proc = subprocess.run(cmd, capture_output=True, text=True, check=False)
    if proc.returncode != 0:
        raise RuntimeError(f"Command failed ({proc.returncode}): {' '.join(cmd)}\n{proc.stderr[-800:]}")
    return proc


def probe_video(video_path: Path) -> dict[str, Any]:
    proc = _run(
        [
            "ffprobe",
            "-v",
            "error",
            "-print_format",
            "json",
            "-show_format",
            "-show_streams",
            str(video_path),
        ]
    )
    data = json.loads(proc.stdout)
    video_stream = next(
        (s for s in data.get("streams", []) if s.get("codec_type") == "video"),
        {},
    )
    has_audio = any(s.get("codec_type") == "audio" for s in data.get("streams", []))
    duration = float(data.get("format", {}).get("duration") or 0.0)
    fps = 0.0
    rate = str(video_stream.get("avg_frame_rate") or "0/1")
    if "/" in rate:
        num, den = rate.split("/", 1)
        if float(den) > 0:
            fps = round(float(num) / float(den), 2)

    return {
        "width": int(video_stream.get("width") or 1920),
        "height": int(video_stream.get("height") or 1080),
        "duration_seconds": round(duration, 3),
        "fps": fps,
        "has_audio": has_audio,
    }


def extract_audio_wav(video_path: Path, dest_wav: Path) -> Path:
    """Extracts mono 16kHz PCM WAV ideal for faster-whisper."""
    dest_wav.parent.mkdir(parents=True, exist_ok=True)
    _run(
        [
            "ffmpeg",
            "-y",
            "-i",
            str(video_path),
            "-vn",
            "-acodec",
            "pcm_s16le",
            "-ar",
            "16000",
            "-ac",
            "1",
            str(dest_wav),
        ]
    )
    return dest_wav


def generate_thumbnail(video_path: Path, dest_jpg: Path, at_seconds: float = 1.0) -> Path:
    dest_jpg.parent.mkdir(parents=True, exist_ok=True)
    _run(
        [
            "ffmpeg",
            "-y",
            "-ss",
            f"{max(0.0, at_seconds):.2f}",
            "-i",
            str(video_path),
            "-frames:v",
            "1",
            "-vf",
            "scale=640:-2",
            "-q:v",
            "3",
            str(dest_jpg),
        ]
    )
    return dest_jpg


def _find_default_fontfile() -> str | None:
    candidates = [
        Path("C:/Windows/Fonts/arial.ttf"),
        Path("C:/Windows/Fonts/segoeui.ttf"),
        Path("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"),
        Path("/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf"),
    ]
    for p in candidates:
        if p.exists():
            return str(p).replace("\\", "/").replace(":", "\\:")
    return None


def _escape_drawtext(text: str) -> str:
    return (
        text.replace("\\", "\\\\")
        .replace(":", "\\:")
        .replace("'", "\\'")
        .replace("%", "\\%")
    )


def _watermark_coords(position: str) -> str:
    mapping = {
        "top_left": "x=36:y=36",
        "top_right": "x=w-tw-36:y=36",
        "bottom_left": "x=36:y=h-th-48",
        "bottom_right": "x=w-tw-36:y=h-th-48",
    }
    return mapping.get(position, mapping["top_right"])


def render_clip_mp4(
    source_path: Path,
    dest_mp4: Path,
    *,
    start_seconds: float,
    end_seconds: float,
    aspect_ratio: str = "9:16",
    crop_x: float = 0.5,
    crop_y: float = 0.5,
    ass_path: Path | None = None,
    watermark_text: str | None = None,
    watermark_position: str = "top_right",
) -> Path:
    info = probe_video(source_path)
    crop_w, crop_h, x_off, y_off = compute_crop_box(
        info["width"], info["height"], aspect_ratio, crop_x=crop_x, crop_y=crop_y
    )
    out_w, out_h = ASPECT_DIMENSIONS.get(aspect_ratio, (1080, 1920))

    filters = [
        f"crop={crop_w}:{crop_h}:{x_off}:{y_off}",
        f"scale={out_w}:{out_h}",
    ]

    if ass_path and ass_path.exists():
        # FFmpeg filter path escaping (forward slashes + escaped colon on Windows)
        escaped = str(ass_path.resolve()).replace("\\", "/").replace(":", "\\:")
        filters.append(f"ass='{escaped}'")

    if watermark_text and watermark_text.strip():
        coords = _watermark_coords(watermark_position)
        safe_text = _escape_drawtext(watermark_text.strip())
        font_opt = _find_default_fontfile()
        font_clause = f"fontfile='{font_opt}':" if font_opt else ""
        filters.append(
            f"drawtext={font_clause}text='{safe_text}':fontcolor=white@0.85:fontsize=30:box=1:boxcolor=black@0.35:boxborderw=8:{coords}"
        )

    duration = max(0.2, end_seconds - start_seconds)
    dest_mp4.parent.mkdir(parents=True, exist_ok=True)
    _run(
        [
            "ffmpeg",
            "-y",
            "-ss",
            f"{max(0.0, start_seconds):.3f}",
            "-i",
            str(source_path),
            "-t",
            f"{duration:.3f}",
            "-vf",
            ",".join(filters),
            "-c:v",
            "libx264",
            "-preset",
            "veryfast",
            "-crf",
            "22",
            "-pix_fmt",
            "yuv420p",
            "-c:a",
            "aac",
            "-b:a",
            "128k",
            "-movflags",
            "+faststart",
            str(dest_mp4),
        ]
    )
    return dest_mp4
