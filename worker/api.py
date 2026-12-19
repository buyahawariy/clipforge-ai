"""Optional FastAPI health & diagnostics wrapper for the CLIPFORGE AI Python worker."""

from __future__ import annotations

import shutil

from fastapi import FastAPI

from config import WorkerConfig

app = FastAPI(title="CLIPFORGE AI Worker API", version="0.1.0")


@app.get("/health")
def health() -> dict[str, object]:
    cfg = WorkerConfig.from_env()
    return {
        "ok": True,
        "worker_id": cfg.worker_id,
        "ffmpeg_available": shutil.which("ffmpeg") is not None,
        "supabase_configured": cfg.is_supabase_configured,
        "stt_provider": cfg.stt_provider,
        "whisper_model": cfg.whisper_model,
        "llm_configured": bool(cfg.gemini_api_key or (cfg.llm_base_url and cfg.llm_api_key)),
        "luma_configured": bool(cfg.luma_api_key),
        "runway_configured": bool(cfg.runway_api_key),
    }
