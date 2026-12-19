import { LUMA_LIMITS, validateAnimationInput } from "@/lib/video-validation";
import type {
  AnimationProvider,
  AnimationProviderJobStatus,
  AnimationSubmitInput,
} from "../types";

interface LumaGenerationResponse {
  id: string;
  state?: "queued" | "dreaming" | "completed" | "failed" | string;
  failure_reason?: string | null;
  assets?: {
    video?: string | null;
  } | null;
}

/**
 * Luma Dream Machine Modify Video adapter.
 * Verified API reference:
 * - POST https://api.lumalabs.ai/dream-machine/v1/generations/video/modify
 * - GET  https://api.lumalabs.ai/dream-machine/v1/generations/{id}
 * - Models: ray-2 (max 10s), ray-flash-2 (max 15s)
 * - Max upload size: 100 MB
 * - Modes: adhere_1..3, flex_1..3, reimagine_1..3
 */
export class LumaModifyVideoProvider implements AnimationProvider {
  readonly id = "luma" as const;
  readonly displayName = "Luma Dream Machine (Modify Video)";
  readonly maxSizeBytes = LUMA_LIMITS.maxSizeBytes;
  readonly models = [
    { id: "ray-2", label: "Ray 2 (max 10s, cinema quality)", maxDurationSeconds: 10 },
    { id: "ray-flash-2", label: "Ray Flash 2 (max 15s, faster)", maxDurationSeconds: 15 },
  ];
  readonly modes = [
    { id: "adhere_1", label: "Adhere 1 (Subtle)", description: "Minimal retexturing, strict fidelity" },
    { id: "adhere_2", label: "Adhere 2", description: "Preserve layout & motion closely" },
    { id: "adhere_3", label: "Adhere 3", description: "Stronger color/texture shift with tight lock" },
    { id: "flex_1", label: "Flex 1 (Balanced)", description: "Balanced style & motion preservation" },
    { id: "flex_2", label: "Flex 2 (Recommended)", description: "Vivid animation while keeping blocking" },
    { id: "flex_3", label: "Flex 3", description: "Creative stylization with original timing" },
    { id: "reimagine_1", label: "Reimagine 1", description: "Major visual world shift" },
    { id: "reimagine_2", label: "Reimagine 2", description: "Heavy stylistic reinterpretation" },
    { id: "reimagine_3", label: "Reimagine 3 (Max)", description: "Full creative overhaul keeping tempo" },
  ];

  private readonly apiKey: string;
  private readonly baseUrl: string;

  constructor(options?: { apiKey?: string; baseUrl?: string }) {
    this.apiKey = options?.apiKey ?? process.env.LUMA_API_KEY?.trim() ?? "";
    this.baseUrl = (
      options?.baseUrl ??
      process.env.LUMA_API_BASE_URL?.trim() ??
      "https://api.lumalabs.ai/dream-machine/v1"
    ).replace(/\/+$/, "");
  }

  isConfigured(): boolean {
    return this.apiKey.length > 0;
  }

  private mapState(data: LumaGenerationResponse): AnimationProviderJobStatus {
    const state = data.state ?? "queued";
    let status: AnimationProviderJobStatus["status"] = "queued";
    let progress = 10;

    if (state === "dreaming") {
      status = "processing";
      progress = 55;
    } else if (state === "completed") {
      status = "completed";
      progress = 100;
    } else if (state === "failed") {
      status = "failed";
      progress = 0;
    }

    return {
      providerJobId: data.id,
      status,
      progress,
      outputUrl: data.assets?.video ?? null,
      errorMessage: data.failure_reason ?? null,
      raw: data as unknown as Record<string, unknown>,
    };
  }

  async submit(input: AnimationSubmitInput): Promise<AnimationProviderJobStatus> {
    if (!this.isConfigured()) {
      throw new Error("LUMA_API_KEY is not configured on the server.");
    }

    const validation = validateAnimationInput({
      provider: "luma",
      model: input.model,
      durationSeconds: input.durationSeconds,
      sizeBytes: input.sizeBytes,
    });
    if (!validation.valid) {
      throw new Error(validation.error);
    }

    const body: Record<string, unknown> = {
      generation_type: "modify_video",
      model: input.model,
      mode: input.mode,
      prompt: input.prompt,
      media: { url: input.sourceUrl },
    };

    if (input.firstFrameUrl) {
      body.first_frame = { url: input.firstFrameUrl };
    }
    if (input.callbackUrl) {
      body.callback_url = input.callbackUrl;
    }

    const response = await fetch(`${this.baseUrl}/generations/video/modify`, {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        Authorization: `Bearer ${this.apiKey}`,
      },
      body: JSON.stringify(body),
    });

    if (!response.ok) {
      const text = await response.text();
      throw new Error(`Luma API submit failed (${response.status}): ${text.slice(0, 400)}`);
    }

    const data = (await response.json()) as LumaGenerationResponse;
    return this.mapState(data);
  }

  async getStatus(providerJobId: string): Promise<AnimationProviderJobStatus> {
    if (!this.isConfigured()) {
      throw new Error("LUMA_API_KEY is not configured on the server.");
    }

    const response = await fetch(
      `${this.baseUrl}/generations/${encodeURIComponent(providerJobId)}`,
      {
        headers: {
          Accept: "application/json",
          Authorization: `Bearer ${this.apiKey}`,
        },
      }
    );

    if (!response.ok) {
      const text = await response.text();
      throw new Error(`Luma API status check failed (${response.status}): ${text.slice(0, 400)}`);
    }

    const data = (await response.json()) as LumaGenerationResponse;
    return this.mapState(data);
  }
}
