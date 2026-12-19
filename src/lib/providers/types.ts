import type {
  AnimationProviderId,
  AspectRatio,
  TranscriptSegment,
  TranscriptWord,
} from "@/lib/types";

export interface ClipCandidate {
  title: string;
  start_seconds: number;
  end_seconds: number;
  excerpt: string;
  hook: string;
  caption: string;
  reason: string;
  viral_score: number;
  suggested_aspect_ratio: AspectRatio;
}

export interface ClipSelectionRequest {
  segments: TranscriptSegment[];
  words?: TranscriptWord[];
  minClips?: number;
  maxClips?: number;
  targetMinSeconds?: number;
  targetMaxSeconds?: number;
  videoTitle?: string;
}

export interface ClipSelectionResponse {
  provider: string;
  model: string;
  clips: ClipCandidate[];
}

export interface LLMClipProvider {
  readonly id: string;
  readonly model: string;
  isConfigured(): boolean;
  selectClips(request: ClipSelectionRequest): Promise<ClipSelectionResponse>;
}

export interface AnimationSubmitInput {
  sourceUrl: string;
  firstFrameUrl?: string;
  model: string;
  mode: string;
  prompt: string;
  durationSeconds: number;
  sizeBytes: number;
  callbackUrl?: string;
}

export interface AnimationProviderJobStatus {
  providerJobId: string;
  status: "queued" | "processing" | "completed" | "failed";
  progress: number;
  outputUrl?: string | null;
  errorMessage?: string | null;
  raw: Record<string, unknown>;
}

export interface AnimationProvider {
  readonly id: AnimationProviderId;
  readonly displayName: string;
  readonly maxSizeBytes: number;
  readonly models: Array<{ id: string; label: string; maxDurationSeconds: number }>;
  readonly modes: Array<{ id: string; label: string; description: string }>;
  isConfigured(): boolean;
  submit(input: AnimationSubmitInput): Promise<AnimationProviderJobStatus>;
  getStatus(providerJobId: string): Promise<AnimationProviderJobStatus>;
}
