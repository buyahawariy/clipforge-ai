"""Video-to-Animation provider adapters for the Python worker (Luma + Runway)."""

from __future__ import annotations

from typing import Any

LUMA_MAX_SIZE_BYTES = 100 * 1024 * 1024
LUMA_MODEL_MAX_DURATION = {"ray-2": 10.0, "ray-flash-2": 15.0}


def validate_luma_limits(model: str, duration_seconds: float, size_bytes: int) -> None:
    if model not in LUMA_MODEL_MAX_DURATION:
        raise ValueError(f"Unsupported Luma model: {model}")
    if size_bytes <= 0 or size_bytes > LUMA_MAX_SIZE_BYTES:
        raise ValueError("Luma Modify Video requires file size between 1 byte and 100 MB.")
    max_dur = LUMA_MODEL_MAX_DURATION[model]
    if duration_seconds <= 0 or duration_seconds > max_dur:
        raise ValueError(
            f"Luma {model} supports max {max_dur:.0f}s (received {duration_seconds:.2f}s)."
        )


class LumaModifyVideoAdapter:
    """Client for https://api.lumalabs.ai/dream-machine/v1/generations/video/modify."""

    def __init__(
        self,
        api_key: str,
        base_url: str = "https://api.lumalabs.ai/dream-machine/v1",
    ) -> None:
        self.api_key = api_key
        self.base_url = base_url.rstrip("/")

    def is_configured(self) -> bool:
        return bool(self.api_key)

    def submit(
        self,
        *,
        source_url: str,
        model: str,
        mode: str,
        prompt: str,
        duration_seconds: float,
        size_bytes: int,
        first_frame_url: str | None = None,
        callback_url: str | None = None,
    ) -> dict[str, Any]:
        if not self.is_configured():
            raise RuntimeError("LUMA_API_KEY is not configured.")
        validate_luma_limits(model, duration_seconds, size_bytes)

        payload: dict[str, Any] = {
            "generation_type": "modify_video",
            "model": model,
            "mode": mode,
            "prompt": prompt,
            "media": {"url": source_url},
        }
        if first_frame_url:
            payload["first_frame"] = {"url": first_frame_url}
        if callback_url:
            payload["callback_url"] = callback_url

        import httpx

        with httpx.Client(timeout=60.0) as client:
            resp = client.post(
                f"{self.base_url}/generations/video/modify",
                headers={
                    "Accept": "application/json",
                    "Content-Type": "application/json",
                    "Authorization": f"Bearer {self.api_key}",
                },
                json=payload,
            )
            resp.raise_for_status()
            return resp.json()

    def get_status(self, generation_id: str) -> dict[str, Any]:
        if not self.is_configured():
            raise RuntimeError("LUMA_API_KEY is not configured.")
        import httpx

        with httpx.Client(timeout=30.0) as client:
            resp = client.get(
                f"{self.base_url}/generations/{generation_id}",
                headers={"Authorization": f"Bearer {self.api_key}"},
            )
            resp.raise_for_status()
            return resp.json()


class RunwayVideoToVideoAdapter:
    """Secondary provider adapter interface for Runway /v1/video_to_video (aleph2)."""

    def __init__(
        self,
        api_key: str,
        base_url: str = "https://api.dev.runwayml.com/v1",
    ) -> None:
        self.api_key = api_key
        self.base_url = base_url.rstrip("/")

    def is_configured(self) -> bool:
        return bool(self.api_key)
