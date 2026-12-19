export type AspectRatio = "9:16" | "1:1" | "16:9";
export type CropMode = "auto_face" | "center" | "left" | "right" | "manual";
export type WatermarkPosition = "top_left" | "top_right" | "bottom_left" | "bottom_right";
export type JobStatus = "queued" | "processing" | "completed" | "failed" | "cancelled";

export interface SubtitleStyle {
  preset: "bold-pop" | "clean-minimal" | "hormozi-yellow" | "neon-glow" | "cinema-box";
  fontFamily: string;
  fontSize: number;
  primaryColor: string;
  highlightColor: string;
  outlineColor: string;
  position: "top" | "center" | "bottom";
  uppercase: boolean;
}

export interface Profile {
  id: string;
  email: string | null;
  full_name: string | null;
  avatar_url: string | null;
  credit_balance: number;
  is_admin: boolean;
  preferred_aspect_ratio: AspectRatio;
  default_caption_style: SubtitleStyle;
  created_at: string;
  updated_at: string;
}

export interface Project {
  id: string;
  user_id: string;
  title: string;
  description: string | null;
  status: "draft" | "processing" | "ready" | "failed" | "archived";
  tags: string[];
  created_at: string;
  updated_at: string;
}

export interface VideoAsset {
  id: string;
  project_id: string;
  user_id: string;
  original_filename: string;
  storage_bucket: string;
  storage_path: string;
  thumbnail_path: string | null;
  mime_type: "video/mp4" | "video/quicktime" | "video/webm";
  file_size_bytes: number;
  duration_seconds: number | null;
  width: number | null;
  height: number | null;
  fps: number | null;
  has_audio: boolean;
  upload_status: "pending" | "uploading" | "uploaded" | "ready" | "failed";
  processing_status:
    | "idle"
    | "queued"
    | "transcribing"
    | "transcribed"
    | "analyzing"
    | "ready"
    | "failed";
  error_message: string | null;
  metadata: Record<string, unknown>;
  created_at: string;
  updated_at: string;
  /** Ephemeral signed URL populated by API routes */
  signed_url?: string | null;
  thumbnail_url?: string | null;
}

export interface TranscriptWord {
  word: string;
  start: number;
  end: number;
  probability?: number;
}

export interface TranscriptSegment {
  id: string;
  start: number;
  end: number;
  text: string;
  words?: TranscriptWord[];
}

export interface Transcript {
  id: string;
  video_asset_id: string;
  user_id: string;
  provider: string;
  model: string;
  language: string;
  full_text: string;
  segments: TranscriptSegment[];
  words: TranscriptWord[];
  duration_seconds: number | null;
  is_edited: boolean;
  created_at: string;
  updated_at: string;
}

export interface Clip {
  id: string;
  project_id: string;
  video_asset_id: string;
  user_id: string;
  title: string;
  start_seconds: number;
  end_seconds: number;
  excerpt: string;
  hook: string;
  caption: string;
  reason: string;
  viral_score: number;
  suggested_aspect_ratio: AspectRatio;
  aspect_ratio: AspectRatio;
  crop_mode: CropMode;
  crop_x: number;
  crop_y: number;
  burn_subtitles: boolean;
  subtitle_style: SubtitleStyle;
  watermark_enabled: boolean;
  watermark_text: string | null;
  watermark_position: WatermarkPosition;
  source_provider: string | null;
  source_model: string | null;
  status: "draft" | "ready" | "exporting" | "exported" | "failed";
  created_at: string;
  updated_at: string;
}

export type AnimationProviderId = "luma" | "runway";
export type LumaModelId = "ray-2" | "ray-flash-2";
export type LumaModeId =
  | "adhere_1"
  | "adhere_2"
  | "adhere_3"
  | "flex_1"
  | "flex_2"
  | "flex_3"
  | "reimagine_1"
  | "reimagine_2"
  | "reimagine_3";

export interface AnimationJob {
  id: string;
  user_id: string;
  project_id: string | null;
  video_asset_id: string | null;
  clip_id: string | null;
  provider: AnimationProviderId;
  model: string;
  mode: string;
  preset_key: string;
  prompt: string;
  style_settings: Record<string, unknown>;
  source_storage_path: string;
  source_duration_seconds: number;
  source_size_bytes: number;
  first_frame_storage_path: string | null;
  output_storage_path: string | null;
  output_url: string | null;
  provider_job_id: string | null;
  status: JobStatus;
  progress: number;
  credit_cost: number;
  credit_tx_id: string | null;
  consent_accepted_at: string;
  consent_provider_name: string;
  retry_count: number;
  error_message: string | null;
  created_at: string;
  updated_at: string;
  completed_at: string | null;
  source_signed_url?: string | null;
}

export interface ExportJob {
  id: string;
  user_id: string;
  project_id: string | null;
  video_asset_id: string | null;
  clip_id: string | null;
  export_type: "mp4" | "srt";
  aspect_ratio: AspectRatio;
  render_options: Record<string, unknown>;
  output_storage_path: string | null;
  output_size_bytes: number | null;
  duration_seconds: number | null;
  status: JobStatus;
  progress: number;
  credit_cost: number;
  error_message: string | null;
  created_at: string;
  updated_at: string;
  completed_at: string | null;
  download_url?: string | null;
  clip_title?: string | null;
}

export interface CreditTransaction {
  id: string;
  user_id: string;
  amount: number;
  balance_after: number;
  tx_type: "grant" | "purchase" | "deduct" | "refund" | "admin_adjustment";
  reason: string;
  reference_type: string | null;
  reference_id: string | null;
  idempotency_key: string;
  metadata: Record<string, unknown>;
  created_at: string;
}

export interface QueueJob {
  id: string;
  user_id: string;
  job_type: "transcribe" | "find_clips" | "export_clip" | "animate_clip" | "generate_thumbnail";
  status: JobStatus;
  priority: number;
  payload: Record<string, unknown>;
  result: Record<string, unknown>;
  progress: number;
  attempts: number;
  max_attempts: number;
  credit_cost: number;
  error_message: string | null;
  created_at: string;
  updated_at: string;
  completed_at: string | null;
}

export interface CreditCostsConfig {
  signup_bonus_credits: number;
  transcribe_per_minute: number;
  ai_clip_finder: number;
  export_clip_mp4: number;
  animate_luma_ray_2_per_sec: number;
  animate_luma_ray_flash_2_per_sec: number;
  animate_runway_per_sec: number;
}

export interface RefundPolicyConfig {
  refund_on_failure: boolean;
  allow_manual_refund_requests: boolean;
}
