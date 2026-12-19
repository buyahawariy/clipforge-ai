export const ALLOWED_VIDEO_MIME_TYPES = [
  "video/mp4",
  "video/quicktime",
  "video/webm",
] as const;

export type AllowedVideoMimeType = (typeof ALLOWED_VIDEO_MIME_TYPES)[number];

export const ALLOWED_VIDEO_EXTENSIONS = [".mp4", ".mov", ".webm"] as const;

export const DEFAULT_MAX_UPLOAD_MB = 500;
export const DEFAULT_MAX_DURATION_SECONDS = 7200; // 2 hours

export const LUMA_LIMITS = {
  maxSizeBytes: 100 * 1024 * 1024, // 100 MB
  maxSizeMb: 100,
  models: {
    "ray-2": { label: "Ray 2 (Cinema Quality)", maxDurationSeconds: 10 },
    "ray-flash-2": { label: "Ray Flash 2 (Faster, Longer)", maxDurationSeconds: 15 },
  },
} as const;

export const RUNWAY_LIMITS = {
  maxSizeBytes: 100 * 1024 * 1024,
  maxSizeMb: 100,
  models: {
    aleph2: { label: "Runway Aleph 2 (Adapter Ready)", maxDurationSeconds: 30 },
  },
} as const;

export function inferVideoMimeType(filename: string, providedMime?: string): AllowedVideoMimeType | null {
  if (providedMime && (ALLOWED_VIDEO_MIME_TYPES as readonly string[]).includes(providedMime)) {
    return providedMime as AllowedVideoMimeType;
  }
  const lower = filename.toLowerCase();
  if (lower.endsWith(".mp4")) return "video/mp4";
  if (lower.endsWith(".mov")) return "video/quicktime";
  if (lower.endsWith(".webm")) return "video/webm";
  return null;
}

export function validateVideoUpload(params: {
  filename: string;
  mimeType: string;
  sizeBytes: number;
  maxSizeMb?: number;
}): { valid: boolean; mimeType?: AllowedVideoMimeType; error?: string } {
  const maxBytes = (params.maxSizeMb ?? DEFAULT_MAX_UPLOAD_MB) * 1024 * 1024;
  const inferred = inferVideoMimeType(params.filename, params.mimeType);

  if (!inferred) {
    return {
      valid: false,
      error: "Unsupported file format. Please upload an MP4, MOV, or WebM video.",
    };
  }
  if (params.sizeBytes <= 0) {
    return { valid: false, error: "File appears to be empty (0 bytes)." };
  }
  if (params.sizeBytes > maxBytes) {
    return {
      valid: false,
      error: `File exceeds maximum size of ${params.maxSizeMb ?? DEFAULT_MAX_UPLOAD_MB} MB.`,
    };
  }

  return { valid: true, mimeType: inferred };
}

export function validateAnimationInput(params: {
  provider: "luma" | "runway";
  model: string;
  durationSeconds: number;
  sizeBytes: number;
}): { valid: boolean; error?: string } {
  if (!Number.isFinite(params.durationSeconds) || params.durationSeconds <= 0) {
    return { valid: false, error: "Source clip duration must be greater than 0 seconds." };
  }
  if (!Number.isFinite(params.sizeBytes) || params.sizeBytes <= 0) {
    return { valid: false, error: "Source file size must be greater than 0 bytes." };
  }

  if (params.provider === "luma") {
    if (params.sizeBytes > LUMA_LIMITS.maxSizeBytes) {
      return {
        valid: false,
        error: `Luma Modify Video allows up to ${LUMA_LIMITS.maxSizeMb} MB per video.`,
      };
    }
    const spec =
      params.model === "ray-2"
        ? LUMA_LIMITS.models["ray-2"]
        : params.model === "ray-flash-2"
          ? LUMA_LIMITS.models["ray-flash-2"]
          : null;
    if (!spec) {
      return { valid: false, error: `Unsupported Luma model: ${params.model}` };
    }
    if (params.durationSeconds > spec.maxDurationSeconds) {
      return {
        valid: false,
        error: `Luma ${params.model} supports a maximum duration of ${spec.maxDurationSeconds}s (got ${params.durationSeconds.toFixed(1)}s). Trim the clip or switch to ray-flash-2 (max 15s).`,
      };
    }
    return { valid: true };
  }

  if (params.sizeBytes > RUNWAY_LIMITS.maxSizeBytes) {
    return {
      valid: false,
      error: `Runway adapter allows up to ${RUNWAY_LIMITS.maxSizeMb} MB per video.`,
    };
  }
  if (params.durationSeconds > RUNWAY_LIMITS.models.aleph2.maxDurationSeconds) {
    return {
      valid: false,
      error: `Runway video_to_video supports a maximum duration of ${RUNWAY_LIMITS.models.aleph2.maxDurationSeconds}s.`,
    };
  }
  return { valid: true };
}
