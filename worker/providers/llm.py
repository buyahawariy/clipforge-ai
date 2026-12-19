"""LLM clip-selection provider abstraction (Gemini or OpenAI-compatible)."""

from __future__ import annotations

from abc import ABC, abstractmethod
from typing import Any

from config import WorkerConfig
from pipeline.clip_validator import anchor_clips_to_transcript

SYSTEM_PROMPT = """You are an elite short-form video editor. Select 5 to 10 standalone viral clips
from the timestamped transcript segments below.

STRICT RULES:
1. NEVER invent timestamps. Always return exact start_segment_id and end_segment_id from the input.
2. NEVER cut mid-sentence.
3. Prefer 15 to 90 second clips with strong hooks, opinion bombs, emotional peaks, or quotable takeaways.
4. Output ONLY valid JSON:
{
  "clips": [
    {
      "title": "Catchy CTR title",
      "start_segment_id": "seg-1",
      "end_segment_id": "seg-3",
      "hook": "Exact opening line",
      "caption": "Short social caption",
      "reason": "Why it scores well",
      "viral_score": 88,
      "suggested_aspect_ratio": "9:16"
    }
  ]
}"""


def _build_user_prompt(segments: list[dict[str, Any]], video_title: str = "") -> str:
    lines = [
        f"[id={s['id']} | {float(s['start']):.2f}s -> {float(s['end']):.2f}s] {s['text'].strip()}"
        for s in segments
    ]
    header = f"Video Title: {video_title}\n" if video_title else ""
    return f"{header}Pick 5-10 high-retention clips.\n\nTRANSCRIPT SEGMENTS:\n" + "\n".join(lines)


class LLMClipProvider(ABC):
    provider_name: str
    model_name: str

    @abstractmethod
    def is_configured(self) -> bool:
        raise NotImplementedError

    @abstractmethod
    def select_clips(
        self, segments: list[dict[str, Any]], video_title: str = ""
    ) -> list[dict[str, Any]]:
        raise NotImplementedError


class GeminiProvider(LLMClipProvider):
    provider_name = "gemini"

    def __init__(self, api_key: str, model: str = "gemini-2.5-flash") -> None:
        self.api_key = api_key
        self.model_name = model

    def is_configured(self) -> bool:
        return bool(self.api_key)

    def select_clips(
        self, segments: list[dict[str, Any]], video_title: str = ""
    ) -> list[dict[str, Any]]:
        if not self.is_configured():
            raise RuntimeError("GEMINI_API_KEY is not configured.")
        url = (
            f"https://generativelanguage.googleapis.com/v1beta/models/{self.model_name}"
            f":generateContent?key={self.api_key}"
        )
        body = {
            "systemInstruction": {"parts": [{"text": SYSTEM_PROMPT}]},
            "contents": [{"role": "user", "parts": [{"text": _build_user_prompt(segments, video_title)}]}],
            "generationConfig": {"temperature": 0.3, "responseMimeType": "application/json"},
        }
        import httpx

        with httpx.Client(timeout=90.0) as client:
            resp = client.post(url, json=body)
            resp.raise_for_status()
            data = resp.json()
        raw = data["candidates"][0]["content"]["parts"][0]["text"]
        return anchor_clips_to_transcript(raw, segments)


class OpenAICompatibleProvider(LLMClipProvider):
    provider_name = "openai_compatible"

    def __init__(self, base_url: str, api_key: str, model: str = "gpt-4o-mini") -> None:
        self.base_url = base_url.rstrip("/")
        self.api_key = api_key
        self.model_name = model

    def is_configured(self) -> bool:
        return bool(self.base_url and self.api_key)

    def select_clips(
        self, segments: list[dict[str, Any]], video_title: str = ""
    ) -> list[dict[str, Any]]:
        if not self.is_configured():
            raise RuntimeError("LLM_BASE_URL and LLM_API_KEY are not configured.")
        body = {
            "model": self.model_name,
            "temperature": 0.3,
            "response_format": {"type": "json_object"},
            "messages": [
                {"role": "system", "content": SYSTEM_PROMPT},
                {"role": "user", "content": _build_user_prompt(segments, video_title)},
            ],
        }
        import httpx

        with httpx.Client(timeout=90.0) as client:
            resp = client.post(
                f"{self.base_url}/chat/completions",
                headers={"Authorization": f"Bearer {self.api_key}"},
                json=body,
            )
            resp.raise_for_status()
            data = resp.json()
        raw = data["choices"][0]["message"]["content"]
        return anchor_clips_to_transcript(raw, segments)


def build_llm_provider(config: WorkerConfig) -> LLMClipProvider:
    if config.llm_provider == "openai_compatible" and config.llm_api_key:
        return OpenAICompatibleProvider(config.llm_base_url, config.llm_api_key, config.llm_model)
    if config.gemini_api_key:
        return GeminiProvider(config.gemini_api_key, config.gemini_model)
    return OpenAICompatibleProvider(config.llm_base_url, config.llm_api_key, config.llm_model)
