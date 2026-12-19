"""Speech-to-Text provider abstraction with faster-whisper word-level timestamps."""

from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any


@dataclass
class WordTimestamp:
    word: str
    start: float
    end: float
    probability: float = 1.0

    def to_dict(self) -> dict[str, Any]:
        return {
            "word": self.word,
            "start": round(self.start, 3),
            "end": round(self.end, 3),
            "probability": round(self.probability, 4),
        }


@dataclass
class SegmentTimestamp:
    id: str
    start: float
    end: float
    text: str
    words: list[WordTimestamp] = field(default_factory=list)

    def to_dict(self) -> dict[str, Any]:
        return {
            "id": self.id,
            "start": round(self.start, 3),
            "end": round(self.end, 3),
            "text": self.text,
            "words": [w.to_dict() for w in self.words],
        }


@dataclass
class TranscriptionResult:
    provider: str
    model: str
    language: str
    duration_seconds: float
    full_text: str
    segments: list[SegmentTimestamp]
    words: list[WordTimestamp]


class STTProvider(ABC):
    @abstractmethod
    def transcribe(self, audio_path: Path, language: str | None = None) -> TranscriptionResult:
        raise NotImplementedError


class FasterWhisperProvider(STTProvider):
    """Local faster-whisper implementation inspired by mutonby/openshorts (MIT)."""

    def __init__(
        self,
        model_size: str = "base",
        device: str = "cpu",
        compute_type: str = "int8",
    ) -> None:
        self.model_size = model_size
        self.device = device
        self.compute_type = compute_type
        self._model: Any = None

    def _get_model(self) -> Any:
        if self._model is None:
            from faster_whisper import WhisperModel

            self._model = WhisperModel(
                self.model_size,
                device=self.device,
                compute_type=self.compute_type,
            )
        return self._model

    def transcribe(self, audio_path: Path, language: str | None = None) -> TranscriptionResult:
        model = self._get_model()
        raw_segments, info = model.transcribe(
            str(audio_path),
            language=language,
            word_timestamps=True,
            vad_filter=True,
        )

        segments: list[SegmentTimestamp] = []
        all_words: list[WordTimestamp] = []
        text_parts: list[str] = []

        for idx, seg in enumerate(raw_segments):
            seg_words: list[WordTimestamp] = []
            for w in getattr(seg, "words", None) or []:
                token = (w.word or "").strip()
                if not token:
                    continue
                wt = WordTimestamp(
                    word=token,
                    start=float(w.start),
                    end=max(float(w.start) + 0.01, float(w.end)),
                    probability=float(getattr(w, "probability", 1.0)),
                )
                seg_words.append(wt)
                all_words.append(wt)

            clean_text = (seg.text or "").strip()
            if not clean_text:
                continue
            text_parts.append(clean_text)
            segments.append(
                SegmentTimestamp(
                    id=f"seg-{idx + 1}",
                    start=float(seg.start),
                    end=max(float(seg.start) + 0.1, float(seg.end)),
                    text=clean_text,
                    words=seg_words,
                )
            )

        return TranscriptionResult(
            provider="faster_whisper",
            model=self.model_size,
            language=getattr(info, "language", language or "en"),
            duration_seconds=float(getattr(info, "duration", 0.0)),
            full_text=" ".join(text_parts),
            segments=segments,
            words=all_words,
        )
