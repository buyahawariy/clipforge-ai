import type { TranscriptSegment } from "./types";

export function formatSrtTime(seconds: number): string {
  const safe = Math.max(0, seconds);
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = Math.floor(safe % 60);
  const ms = Math.round((safe - Math.floor(safe)) * 1000);
  const carrySec = ms === 1000 ? 1 : 0;
  const finalMs = ms === 1000 ? 0 : ms;
  return `${String(hrs).padStart(2, "0")}:${String(mins).padStart(2, "0")}:${String(secs + carrySec).padStart(2, "0")},${String(finalMs).padStart(3, "0")}`;
}

export function segmentsToSrt(segments: TranscriptSegment[]): string {
  const sorted = [...segments]
    .filter((s) => s.text.trim().length > 0 && s.end > s.start)
    .sort((a, b) => a.start - b.start);

  return sorted
    .map((seg, index) => {
      return `${index + 1}\n${formatSrtTime(seg.start)} --> ${formatSrtTime(seg.end)}\n${seg.text.trim()}\n`;
    })
    .join("\n");
}

export function splitSegment(segment: TranscriptSegment): [TranscriptSegment, TranscriptSegment] {
  const words = segment.text.trim().split(/\s+/).filter(Boolean);
  const midpointWordIdx = Math.max(1, Math.floor(words.length / 2));
  const firstText = words.slice(0, midpointWordIdx).join(" ");
  const secondText = words.slice(midpointWordIdx).join(" ") || firstText;
  const duration = Math.max(0.2, segment.end - segment.start);
  const ratio = words.length > 1 ? midpointWordIdx / words.length : 0.5;
  const splitTime = Number((segment.start + duration * ratio).toFixed(3));

  const first: TranscriptSegment = {
    id: `${segment.id}-a-${Date.now()}`,
    start: segment.start,
    end: Math.max(segment.start + 0.1, splitTime),
    text: firstText,
  };
  const second: TranscriptSegment = {
    id: `${segment.id}-b-${Date.now() + 1}`,
    start: Math.max(segment.start + 0.1, splitTime),
    end: Math.max(splitTime + 0.1, segment.end),
    text: secondText,
  };
  return [first, second];
}

export function mergeSegments(
  segments: TranscriptSegment[],
  index: number
): TranscriptSegment[] {
  if (index < 0 || index >= segments.length - 1) return segments;
  const current = segments[index];
  const next = segments[index + 1];
  const merged: TranscriptSegment = {
    id: current.id,
    start: Math.min(current.start, next.start),
    end: Math.max(current.end, next.end),
    text: `${current.text.trim()} ${next.text.trim()}`.trim(),
  };
  return [...segments.slice(0, index), merged, ...segments.slice(index + 2)];
}

export function rebuildFullText(segments: TranscriptSegment[]): string {
  return [...segments]
    .sort((a, b) => a.start - b.start)
    .map((s) => s.text.trim())
    .filter(Boolean)
    .join(" ");
}
