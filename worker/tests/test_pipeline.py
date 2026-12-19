"""Unit tests for SRT/ASS caption generation, reframer crop math, and Luma limits."""

import shutil
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from pipeline.captions import format_ass_time, format_srt_time, generate_srt, write_ass_subtitles
from pipeline.media import extract_audio_wav, generate_thumbnail, probe_video, render_clip_mp4
from pipeline.reframer import compute_crop_box
from providers.animation import validate_luma_limits


class TestCaptionsAndReframer(unittest.TestCase):
    def test_srt_and_ass_formatting(self) -> None:
        self.assertEqual(format_srt_time(61.25), "00:01:01,250")
        self.assertEqual(format_ass_time(61.25), "0:01:01.25")
        srt = generate_srt(
            [
                {"start": 10.0, "end": 12.5, "text": "Hello world."},
                {"start": 13.0, "end": 16.0, "text": "Second line."},
            ],
            offset=10.0,
            max_duration=5.0,
        )
        self.assertIn("00:00:00,000 --> 00:00:02,500", srt)
        self.assertIn("00:00:03,000 --> 00:00:05,000", srt)

    def test_crop_box_even_and_bounded(self) -> None:
        cw, ch, x, y = compute_crop_box(1920, 1080, "9:16", crop_x=0.5, crop_y=0.5)
        self.assertEqual(cw % 2, 0)
        self.assertEqual(ch % 2, 0)
        self.assertLessEqual(x + cw, 1920)
        self.assertLessEqual(y + ch, 1080)
        self.assertEqual(ch, 1080)
        self.assertAlmostEqual(cw / ch, 9 / 16, delta=0.01)

    def test_luma_duration_and_size_limits(self) -> None:
        validate_luma_limits("ray-2", 10.0, 50 * 1024 * 1024)
        validate_luma_limits("ray-flash-2", 15.0, 99 * 1024 * 1024)
        with self.assertRaises(ValueError):
            validate_luma_limits("ray-2", 11.0, 10 * 1024 * 1024)
        with self.assertRaises(ValueError):
            validate_luma_limits("ray-flash-2", 16.0, 10 * 1024 * 1024)
        with self.assertRaises(ValueError):
            validate_luma_limits("ray-flash-2", 5.0, 101 * 1024 * 1024)

    @unittest.skipIf(shutil.which("ffmpeg") is None, "ffmpeg not available")
    def test_ffmpeg_real_end_to_end_smoke(self) -> None:
        import subprocess

        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            src = root / "sample.mp4"
            subprocess.run(
                [
                    "ffmpeg",
                    "-y",
                    "-f",
                    "lavfi",
                    "-i",
                    "testsrc=duration=2:size=1280x720:rate=25",
                    "-f",
                    "lavfi",
                    "-i",
                    "sine=frequency=440:duration=2",
                    "-c:v",
                    "libx264",
                    "-pix_fmt",
                    "yuv420p",
                    "-c:a",
                    "aac",
                    str(src),
                ],
                check=True,
                capture_output=True,
            )

            info = probe_video(src)
            self.assertEqual(info["width"], 1280)
            self.assertEqual(info["height"], 720)
            self.assertTrue(info["has_audio"])

            wav = extract_audio_wav(src, root / "audio.wav")
            self.assertTrue(wav.exists() and wav.stat().st_size > 1000)

            thumb = generate_thumbnail(src, root / "thumb.jpg", at_seconds=0.5)
            self.assertTrue(thumb.exists() and thumb.stat().st_size > 500)

            ass = write_ass_subtitles(
                [{"start": 0.0, "end": 1.8, "text": "ClipForge AI test"}],
                root / "caps.ass",
                width=1080,
                height=1920,
            )
            out = render_clip_mp4(
                src,
                root / "out_9x16.mp4",
                start_seconds=0.0,
                end_seconds=1.5,
                aspect_ratio="9:16",
                crop_x=0.5,
                ass_path=ass,
                watermark_text="@clipforge",
            )
            out_info = probe_video(out)
            self.assertEqual(out_info["width"], 1080)
            self.assertEqual(out_info["height"], 1920)


if __name__ == "__main__":
    unittest.main()
