import { RUNWAY_LIMITS, validateAnimationInput } from "@/lib/video-validation";
import type {
  AnimationProvider,
  AnimationProviderJobStatus,
  AnimationSubmitInput,
} from "../types";

/**
 * Second Video-to-Video provider adapter: Runway video_to_video (Aleph 2).
 * Structured cleanly behind the same AnimationProvider interface.
 * Set RUNWAY_API_KEY to activate. Note: gen4_aleph was superseded by aleph2.
 */
export class RunwayVideoToVideoProvider implements AnimationProvider {
  readonly id = "runway" as const;
  readonly displayName = "Runway (video_to_video — Aleph 2)";
  readonly maxSizeBytes = RUNWAY_LIMITS.maxSizeBytes;
  readonly models = [
    { id: "aleph2", label: "Aleph 2 (max 30s, adapter ready)", maxDurationSeconds: 30 },
  ];
  readonly modes = [
    { id: "default", label: "Prompt Directed", description: "Style transfer driven by prompt" },
  ];

  private readonly apiKey: string;
  private readonly baseUrl: string;

  constructor(options?: { apiKey?: string; baseUrl?: string }) {
    this.apiKey = options?.apiKey ?? process.env.RUNWAY_API_KEY?.trim() ?? "";
    this.baseUrl = (
      options?.baseUrl ??
      process.env.RUNWAY_API_BASE_URL?.trim() ??
      "https://api.dev.runwayml.com/v1"
    ).replace(/\/+$/, "");
  }

  isConfigured(): boolean {
    return this.apiKey.length > 0;
  }

  async submit(input: AnimationSubmitInput): Promise<AnimationProviderJobStatus> {
    if (!this.isConfigured()) {
      throw new Error(
        "RUNWAY_API_KEY is not configured. Runway video_to_video is queued as the second provider adapter."
      );
    }

    const validation = validateAnimationInput({
      provider: "runway",
      model: input.model,
      durationSeconds: input.durationSeconds,
      sizeBytes: input.sizeBytes,
    });
    if (!validation.valid) {
      throw new Error(validation.error);
    }

    const response = await fetch(`${this.baseUrl}/video_to_video`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${this.apiKey}`,
        "X-Runway-Version": "2024-11-06",
      },
      body: JSON.stringify({
        model: input.model,
        videoUri: input.sourceUrl,
        promptText: input.prompt,
      }),
    });

    if (!response.ok) {
      const text = await response.text();
      throw new Error(`Runway API submit failed (${response.status}): ${text.slice(0, 400)}`);
    }

    const data = (await response.json()) as { id: string; status?: string };
    return {
      providerJobId: data.id,
      status: "queued",
      progress: 10,
      raw: data as unknown as Record<string, unknown>,
    };
  }

  async getStatus(providerJobId: string): Promise<AnimationProviderJobStatus> {
    if (!this.isConfigured()) {
      throw new Error("RUNWAY_API_KEY is not configured.");
    }

    const response = await fetch(`${this.baseUrl}/tasks/${encodeURIComponent(providerJobId)}`, {
      headers: {
        Authorization: `Bearer ${this.apiKey}`,
        "X-Runway-Version": "2024-11-06",
      },
    });

    if (!response.ok) {
      const text = await response.text();
      throw new Error(`Runway API status check failed (${response.status}): ${text.slice(0, 400)}`);
    }

    const data = (await response.json()) as {
      id: string;
      status?: string;
      output?: string[];
      failure?: string;
      progress?: number;
    };

    const rawStatus = (data.status ?? "PENDING").toUpperCase();
    const mapped: AnimationProviderJobStatus["status"] =
      rawStatus === "SUCCEEDED"
        ? "completed"
        : rawStatus === "FAILED" || rawStatus === "CANCELLED"
          ? "failed"
          : rawStatus === "RUNNING"
            ? "processing"
            : "queued";

    return {
      providerJobId: data.id,
      status: mapped,
      progress: mapped === "completed" ? 100 : mapped === "processing" ? Math.round((data.progress ?? 0.5) * 100) : 10,
      outputUrl: data.output?.[0] ?? null,
      errorMessage: data.failure ?? null,
      raw: data as unknown as Record<string, unknown>,
    };
  }
}
