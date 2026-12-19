"""Standalone polling worker for CLIPFORGE AI.

Processes Supabase `public.jobs` rows:
- transcribe: FFmpeg audio extract -> faster-whisper word timestamps -> save transcripts
- find_clips: LLM moment selection anchored strictly to real transcript segments
- export_clip: FFmpeg trim + face-tracked/manual crop + burned-in ASS captions + watermark
"""

from __future__ import annotations

import logging
import shutil
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from config import WorkerConfig
from db import SupabaseQueueClient
from pipeline.captions import write_ass_subtitles
from pipeline.media import (
    extract_audio_wav,
    generate_thumbnail,
    probe_video,
    render_clip_mp4,
)
from pipeline.reframer import ASPECT_DIMENSIONS, detect_primary_face_center_x
from providers.llm import build_llm_provider
from providers.stt import FasterWhisperProvider

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)
logger = logging.getLogger("clipforge.worker")


def handle_transcribe(
    db: SupabaseQueueClient,
    config: WorkerConfig,
    job: dict[str, Any],
    workdir: Path,
) -> dict[str, Any]:
    payload = job["payload"]
    video_asset_id = payload["video_asset_id"]
    bucket = payload.get("storage_bucket", "videos")
    storage_path = payload["storage_path"]

    db.table("video_assets").update({"processing_status": "transcribing"}).eq(
        "id", video_asset_id
    ).execute()

    local_video = workdir / "source.mp4"
    local_wav = workdir / "audio.wav"
    local_thumb = workdir / "thumb.jpg"

    db.update_job_progress(job["id"], 10)
    db.download_file(bucket, storage_path, local_video)

    meta = probe_video(local_video)
    thumb_path_remote = None
    try:
        generate_thumbnail(local_video, local_thumb, at_seconds=min(2.0, meta["duration_seconds"] * 0.1))
        thumb_path_remote = f"{job['user_id']}/{payload['project_id']}/{video_asset_id}-thumb.jpg"
        db.upload_file("thumbnails", thumb_path_remote, local_thumb, content_type="image/jpeg")
    except Exception as exc:
        logger.warning("Thumbnail generation skipped: %s", exc)

    db.update_job_progress(job["id"], 30)
    extract_audio_wav(local_video, local_wav)

    stt = FasterWhisperProvider(
        model_size=config.whisper_model,
        device=config.whisper_device,
        compute_type=config.whisper_compute_type,
    )
    db.update_job_progress(job["id"], 50)
    result = stt.transcribe(local_wav)

    db.table("transcripts").upsert(
        {
            "video_asset_id": video_asset_id,
            "user_id": job["user_id"],
            "provider": result.provider,
            "model": result.model,
            "language": result.language,
            "full_text": result.full_text,
            "segments": [s.to_dict() for s in result.segments],
            "words": [w.to_dict() for w in result.words],
            "duration_seconds": result.duration_seconds or meta["duration_seconds"],
        },
        on_conflict="video_asset_id",
    ).execute()

    update_asset: dict[str, Any] = {
        "duration_seconds": meta["duration_seconds"] or result.duration_seconds,
        "width": meta["width"],
        "height": meta["height"],
        "fps": meta["fps"],
        "has_audio": meta["has_audio"],
        "upload_status": "ready",
        "processing_status": "transcribed",
    }
    if thumb_path_remote:
        update_asset["thumbnail_path"] = thumb_path_remote

    db.table("video_assets").update(update_asset).eq("id", video_asset_id).execute()
    db.table("projects").update({"status": "ready"}).eq("id", payload["project_id"]).execute()

    return {
        "video_asset_id": video_asset_id,
        "language": result.language,
        "segment_count": len(result.segments),
        "word_count": len(result.words),
    }


def handle_find_clips(
    db: SupabaseQueueClient,
    config: WorkerConfig,
    job: dict[str, Any],
) -> dict[str, Any]:
    payload = job["payload"]
    video_asset_id = payload["video_asset_id"]
    tr_res = db.table("transcripts").select("*").eq("video_asset_id", video_asset_id).single().execute()
    segments = (tr_res.data or {}).get("segments") or []
    if not segments:
        raise RuntimeError("No transcript segments found for clip selection.")

    llm = build_llm_provider(config)
    clips = llm.select_clips(segments, video_title=payload.get("video_title", ""))
    if not clips:
        raise RuntimeError("LLM returned zero valid anchored clips.")

    rows = [
        {
            **c,
            "project_id": payload["project_id"],
            "video_asset_id": video_asset_id,
            "user_id": job["user_id"],
            "aspect_ratio": c["suggested_aspect_ratio"],
            "source_provider": llm.provider_name,
            "source_model": llm.model_name,
            "status": "ready",
        }
        for c in clips
    ]
    db.table("clips").insert(rows).execute()
    db.table("video_assets").update({"processing_status": "ready"}).eq("id", video_asset_id).execute()
    return {"clip_count": len(rows), "provider": llm.provider_name, "model": llm.model_name}


def handle_export_clip(
    db: SupabaseQueueClient,
    job: dict[str, Any],
    workdir: Path,
) -> dict[str, Any]:
    payload = job["payload"]
    export_job_id = payload["export_job_id"]
    clip_id = payload["clip_id"]
    video_asset_id = payload["video_asset_id"]

    db.table("export_jobs").update({"status": "processing", "progress": 10}).eq(
        "id", export_job_id
    ).execute()

    local_source = workdir / "source.mp4"
    local_out = workdir / f"export-{export_job_id}.mp4"
    local_ass = workdir / "captions.ass"

    db.download_file(payload.get("source_bucket", "videos"), payload["source_path"], local_source)
    db.update_job_progress(job["id"], 30)

    start_sec = float(payload["start_seconds"])
    end_sec = float(payload["end_seconds"])
    aspect_ratio = str(payload.get("aspect_ratio") or "9:16")
    crop_mode = str(payload.get("crop_mode") or "auto_face")
    crop_x = float(payload.get("crop_x", 0.5))
    crop_y = float(payload.get("crop_y", 0.5))

    if crop_mode == "left":
        crop_x = 0.15
    elif crop_mode == "right":
        crop_x = 0.85
    elif crop_mode == "center":
        crop_x = 0.5
    elif crop_mode == "auto_face":
        detected = detect_primary_face_center_x(local_source, start_sec, end_sec)
        if detected is not None:
            crop_x = detected

    ass_path: Path | None = None
    if payload.get("burn_subtitles", True):
        tr_res = db.table("transcripts").select("segments").eq("video_asset_id", video_asset_id).single().execute()
        segments = (tr_res.data or {}).get("segments") or []
        if segments:
            out_w, out_h = ASPECT_DIMENSIONS.get(aspect_ratio, (1080, 1920))
            ass_path = write_ass_subtitles(
                segments,
                local_ass,
                width=out_w,
                height=out_h,
                offset=start_sec,
                duration=end_sec - start_sec,
                style=payload.get("subtitle_style"),
            )

    db.update_job_progress(job["id"], 60)
    render_clip_mp4(
        local_source,
        local_out,
        start_seconds=start_sec,
        end_seconds=end_sec,
        aspect_ratio=aspect_ratio,
        crop_x=crop_x,
        crop_y=crop_y,
        ass_path=ass_path,
        watermark_text=payload.get("watermark_text") if payload.get("watermark_enabled") else None,
        watermark_position=str(payload.get("watermark_position") or "top_right"),
    )

    remote_path = f"{job['user_id']}/exports/{export_job_id}.mp4"
    db.upload_file("exports", remote_path, local_out, content_type="video/mp4")
    file_size = local_out.stat().st_size

    now_iso = datetime.now(timezone.utc).isoformat()
    db.table("export_jobs").update(
        {
            "status": "completed",
            "progress": 100,
            "output_storage_path": remote_path,
            "output_size_bytes": file_size,
            "completed_at": now_iso,
        }
    ).eq("id", export_job_id).execute()
    db.table("clips").update({"status": "exported"}).eq("id", clip_id).execute()

    return {"export_job_id": export_job_id, "output_storage_path": remote_path, "size_bytes": file_size}


def process_job(db: SupabaseQueueClient, config: WorkerConfig, job: dict[str, Any]) -> None:
    job_id = job["id"]
    job_type = job["job_type"]
    workdir = config.temp_dir / job_id
    workdir.mkdir(parents=True, exist_ok=True)
    logger.info("Processing job %s (%s)", job_id, job_type)

    try:
        if job_type == "transcribe":
            result = handle_transcribe(db, config, job, workdir)
        elif job_type == "find_clips":
            result = handle_find_clips(db, config, job)
        elif job_type == "export_clip":
            result = handle_export_clip(db, job, workdir)
        else:
            raise ValueError(f"Unsupported worker job_type: {job_type}")

        db.complete_job(job_id, result)
        logger.info("Completed job %s (%s)", job_id, job_type)
    except Exception as exc:
        logger.exception("Job %s (%s) failed: %s", job_id, job_type, exc)
        db.fail_job(job_id, str(exc))
        # Propagate failure to linked export/asset rows
        payload = job.get("payload") or {}
        if job_type == "export_clip" and payload.get("export_job_id"):
            db.table("export_jobs").update(
                {"status": "failed", "error_message": str(exc)[:500]}
            ).eq("id", payload["export_job_id"]).execute()
        elif job_type == "transcribe" and payload.get("video_asset_id"):
            db.table("video_assets").update(
                {"processing_status": "failed", "error_message": str(exc)[:500]}
            ).eq("id", payload["video_asset_id"]).execute()
    finally:
        shutil.rmtree(workdir, ignore_errors=True)


def run_loop() -> None:
    config = WorkerConfig.from_env()
    if not config.is_supabase_configured:
        logger.error("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are missing. Check worker/.env.example.")
        raise SystemExit(1)

    db = SupabaseQueueClient(config)
    logger.info(
        "CLIPFORGE AI worker started (id=%s, whisper=%s, poll=%ss)",
        config.worker_id,
        config.whisper_model,
        config.poll_interval_seconds,
    )

    while True:
        try:
            job = db.claim_next_job(["transcribe", "find_clips", "export_clip"])
            if job:
                process_job(db, config, job)
            else:
                time.sleep(config.poll_interval_seconds)
        except KeyboardInterrupt:
            logger.info("Worker stopped by user.")
            break
        except Exception as exc:
            logger.exception("Worker loop error: %s", exc)
            time.sleep(config.poll_interval_seconds)


if __name__ == "__main__":
    run_loop()
