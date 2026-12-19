"""Face-tracked 9:16 / 1:1 / 16:9 reframing math (optional MediaPipe + smooth fallback)."""

from __future__ import annotations

from pathlib import Path

ASPECT_DIMENSIONS: dict[str, tuple[int, int]] = {
    "9:16": (1080, 1920),
    "1:1": (1080, 1080),
    "16:9": (1920, 1080),
}


def compute_crop_box(
    src_w: int,
    src_h: int,
    target_aspect: str,
    crop_x: float = 0.5,
    crop_y: float = 0.5,
) -> tuple[int, int, int, int]:
    """Returns (crop_w, crop_h, x_offset, y_offset) clamped strictly inside source bounds."""
    out_w, out_h = ASPECT_DIMENSIONS.get(target_aspect, (1080, 1920))
    target_ratio = out_w / out_h
    src_ratio = src_w / src_h

    if src_ratio > target_ratio:
        crop_h = src_h
        crop_w = max(2, int(round(src_h * target_ratio)))
    else:
        crop_w = src_w
        crop_h = max(2, int(round(src_w / target_ratio)))

    # Ensure even dimensions for yuv420p H.264
    crop_w -= crop_w % 2
    crop_h -= crop_h % 2

    max_x = max(0, src_w - crop_w)
    max_y = max(0, src_h - crop_h)
    clamped_x = max(0.0, min(1.0, crop_x))
    clamped_y = max(0.0, min(1.0, crop_y))

    x_off = int(round(max_x * clamped_x))
    y_off = int(round(max_y * clamped_y))
    return crop_w, crop_h, x_off, y_off


def detect_primary_face_center_x(
    video_path: Path, start_seconds: float, end_seconds: float, samples: int = 8
) -> float | None:
    """
    Uses MediaPipe Face Detection (if installed) to locate the active speaker's median X center.
    Gracefully returns None so the caller falls back to center/manual crop when MediaPipe isn't installed.
    """
    try:
        import cv2  # type: ignore
        import mediapipe as mp  # type: ignore
    except ImportError:
        return None

    cap = cv2.VideoCapture(str(video_path))
    if not cap.isOpened():
        return None

    xs: list[float] = []
    duration = max(0.5, end_seconds - start_seconds)
    detector = mp.solutions.face_detection.FaceDetection(
        model_selection=1, min_detection_confidence=0.5
    )

    try:
        for i in range(samples):
            ts = start_seconds + (duration * (i + 0.5) / samples)
            cap.set(cv2.CAP_PROP_POS_MSEC, ts * 1000.0)
            ok, frame = cap.read()
            if not ok or frame is None:
                continue
            rgb = cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)
            result = detector.process(rgb)
            if not result.detections:
                continue
            best = max(
                result.detections,
                key=lambda d: d.location_data.relative_bounding_box.width
                * d.location_data.relative_bounding_box.height,
            )
            bb = best.location_data.relative_bounding_box
            xs.append(float(bb.xmin + bb.width / 2.0))
    finally:
        cap.release()
        detector.close()

    if not xs:
        return None
    xs.sort()
    return xs[len(xs) // 2]
