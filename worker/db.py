"""Supabase client wrapper for worker queue polling & storage."""

from __future__ import annotations

from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from config import WorkerConfig


class SupabaseQueueClient:
    """Thin wrapper around supabase-py using the service_role key."""

    def __init__(self, config: WorkerConfig) -> None:
        if not config.is_supabase_configured:
            raise RuntimeError("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required.")
        from supabase import create_client

        self.config = config
        self.client = create_client(config.supabase_url, config.supabase_service_role_key)

    def claim_next_job(self, job_types: list[str] | None = None) -> dict[str, Any] | None:
        params: dict[str, Any] = {"p_worker_id": self.config.worker_id}
        if job_types:
            params["p_job_types"] = job_types
        res = self.client.rpc("claim_next_job", params).execute()
        rows = res.data or []
        return rows[0] if rows else None

    def update_job_progress(self, job_id: str, progress: int) -> None:
        self.client.table("jobs").update({"progress": max(0, min(100, int(progress)))}).eq(
            "id", job_id
        ).execute()

    def complete_job(self, job_id: str, result: dict[str, Any] | None = None) -> None:
        self.client.table("jobs").update(
            {
                "status": "completed",
                "progress": 100,
                "result": result or {},
                "completed_at": datetime.now(timezone.utc).isoformat(),
            }
        ).eq("id", job_id).execute()

    def fail_job(self, job_id: str, error_message: str) -> dict[str, Any] | None:
        res = self.client.rpc(
            "fail_job_with_retry",
            {"p_job_id": job_id, "p_error_message": error_message[:1500]},
        ).execute()
        return res.data

    def download_file(self, bucket: str, storage_path: str, dest: Path) -> Path:
        data = self.client.storage.from_(bucket).download(storage_path)
        dest.parent.mkdir(parents=True, exist_ok=True)
        dest.write_bytes(data)
        return dest

    def upload_file(
        self, bucket: str, storage_path: str, src: Path, content_type: str = "video/mp4"
    ) -> str:
        with src.open("rb") as fh:
            self.client.storage.from_(bucket).upload(
                storage_path,
                fh,
                file_options={"content-type": content_type, "upsert": "true"},
            )
        return storage_path

    def table(self, name: str):
        return self.client.table(name)
