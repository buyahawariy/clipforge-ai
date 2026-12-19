"""Unit tests for transcript timestamp anchoring (never invent times or cut mid-sentence)."""

import json
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from pipeline.clip_validator import anchor_clips_to_transcript


SEGMENTS = [
    {"id": "seg-1", "start": 0.5, "end": 4.2, "text": "Most teams hire too early."},
    {"id": "seg-2", "start": 4.3, "end": 9.8, "text": "When we stayed small and focused"},
    {"id": "seg-3", "start": 9.9, "end": 15.6, "text": "our release speed tripled in one month."},
    {"id": "seg-4", "start": 16.0, "end": 21.0, "text": "Cut meetings before adding headcount."},
]


class TestClipValidator(unittest.TestCase):
    def test_anchors_by_segment_ids_and_extends_mid_sentence(self) -> None:
        llm_raw = json.dumps(
            {
                "clips": [
                    {
                        "title": "Stay Small, Ship 3x Faster",
                        "start_segment_id": "seg-1",
                        "end_segment_id": "seg-2",  # ends mid-sentence!
                        "hook": "Most teams hire too early.",
                        "viral_score": 92,
                        "suggested_aspect_ratio": "9:16",
                    }
                ]
            }
        )
        clips = anchor_clips_to_transcript(llm_raw, SEGMENTS)
        self.assertEqual(len(clips), 1)
        self.assertEqual(clips[0]["start_seconds"], 0.5)
        # Extended automatically to end of seg-3 because seg-2 had no terminal punctuation
        self.assertEqual(clips[0]["end_seconds"], 15.6)
        self.assertIn("tripled in one month.", clips[0]["excerpt"])

    def test_snaps_hallucinated_numeric_timestamps_to_real_segments(self) -> None:
        llm_raw = json.dumps(
            {
                "clips": [
                    {
                        "title": "Cut Meetings First",
                        "start": 16.4,
                        "end": 999.0,  # bogus hallucinated timestamp
                        "viral_score": 81,
                    }
                ]
            }
        )
        clips = anchor_clips_to_transcript(llm_raw, SEGMENTS)
        self.assertEqual(len(clips), 1)
        self.assertEqual(clips[0]["start_seconds"], 16.0)
        self.assertEqual(clips[0]["end_seconds"], 21.0)

    def test_handles_markdown_fenced_json_and_deduplicates(self) -> None:
        llm_raw = """```json
        {"clips": [
          {"title": "A", "start_segment_id": "seg-4", "end_segment_id": "seg-4", "viral_score": 70},
          {"title": "B", "start_segment_id": "seg-4", "end_segment_id": "seg-4", "viral_score": 90}
        ]}
        ```"""
        clips = anchor_clips_to_transcript(llm_raw, SEGMENTS)
        self.assertEqual(len(clips), 1)


if __name__ == "__main__":
    unittest.main()
