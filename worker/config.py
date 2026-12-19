"""Worker configuration loaded from environment variables."""

from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path

try:
    from dotenv import load_dotenv
    load_dotenv()
except ImportError:
    pass


@dataclass(frozen=True)
class WorkerConfig:
    worker_id: str
    poll_interval_seconds: float
    temp_dir: Path
    supabase_url: str
    supabase_service_role_key: str
    stt_provider: str
    whisper_model: str
    whisper_device: str
    whisper_compute_type: str
    llm_provider: str
    gemini_api_key: str
    gemini_model: str
    llm_base_url: str
    llm_api_key: str
    llm_model: str
    luma_api_key: str
    luma_api_base_url: str
    runway_api_key: str
    runway_api_base_url: str

    @classmethod
    def from_env(cls) -> "WorkerConfig":
        temp_dir = Path(os.getenv("TEMP_DIR", "./tmp")).resolve()
        temp_dir.mkdir(parents=True, exist_ok=True)
        return cls(
            worker_id=os.getenv("WORKER_ID", f"clipforge-worker-{os.getpid()}"),
            poll_interval_seconds=max(1.0, float(os.getenv("POLL_INTERVAL_SECONDS", "3"))),
            temp_dir=temp_dir,
            supabase_url=os.getenv("SUPABASE_URL", "").strip().rstrip("/"),
            supabase_service_role_key=os.getenv("SUPABASE_SERVICE_ROLE_KEY", "").strip(),
            stt_provider=os.getenv("STT_PROVIDER", "faster_whisper").strip().lower(),
            whisper_model=os.getenv("WHISPER_MODEL", "base").strip(),
            whisper_device=os.getenv("WHISPER_DEVICE", "cpu").strip(),
            whisper_compute_type=os.getenv("WHISPER_COMPUTE_TYPE", "int8").strip(),
            llm_provider=os.getenv("LLM_PROVIDER", "gemini").strip().lower(),
            gemini_api_key=os.getenv("GEMINI_API_KEY", "").strip(),
            gemini_model=os.getenv("GEMINI_MODEL", "gemini-2.5-flash").strip(),
            llm_base_url=os.getenv("LLM_BASE_URL", "https://api.openai.com/v1").strip().rstrip("/"),
            llm_api_key=os.getenv("LLM_API_KEY", "").strip(),
            llm_model=os.getenv("LLM_MODEL", "gpt-4o-mini").strip(),
            luma_api_key=os.getenv("LUMA_API_KEY", "").strip(),
            luma_api_base_url=os.getenv(
                "LUMA_API_BASE_URL", "https://api.lumalabs.ai/dream-machine/v1"
            ).strip().rstrip("/"),
            runway_api_key=os.getenv("RUNWAY_API_KEY", "").strip(),
            runway_api_base_url=os.getenv(
                "RUNWAY_API_BASE_URL", "https://api.dev.runwayml.com/v1"
            ).strip().rstrip("/"),
        )

    @property
    def is_supabase_configured(self) -> bool:
        return bool(self.supabase_url and self.supabase_service_role_key)
