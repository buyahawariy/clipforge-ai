import type { ClipSelectionRequest, ClipSelectionResponse, LLMClipProvider } from "../types";
import {
  CLIP_SELECTION_SYSTEM_PROMPT,
  buildClipSelectionUserPrompt,
  parseAndAnchorClips,
} from "./prompts";

export class OpenAICompatibleClipProvider implements LLMClipProvider {
  readonly id = "openai_compatible";
  readonly model: string;
  private readonly baseUrl: string;
  private readonly apiKey: string;

  constructor(options?: { baseUrl?: string; apiKey?: string; model?: string }) {
    this.baseUrl = (options?.baseUrl ?? process.env.LLM_BASE_URL?.trim() ?? "https://api.openai.com/v1").replace(
      /\/+$/,
      ""
    );
    this.apiKey = options?.apiKey ?? process.env.LLM_API_KEY?.trim() ?? "";
    this.model = options?.model ?? process.env.LLM_MODEL?.trim() ?? "gpt-4o-mini";
  }

  isConfigured(): boolean {
    return this.apiKey.length > 0 && this.baseUrl.length > 0;
  }

  async selectClips(request: ClipSelectionRequest): Promise<ClipSelectionResponse> {
    if (!this.isConfigured()) {
      throw new Error("LLM_BASE_URL and LLM_API_KEY are not configured.");
    }

    const userPrompt = buildClipSelectionUserPrompt({
      segments: request.segments,
      minClips: request.minClips,
      maxClips: request.maxClips,
      videoTitle: request.videoTitle,
    });

    const response = await fetch(`${this.baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${this.apiKey}`,
      },
      body: JSON.stringify({
        model: this.model,
        temperature: 0.3,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: CLIP_SELECTION_SYSTEM_PROMPT },
          { role: "user", content: userPrompt },
        ],
      }),
    });

    if (!response.ok) {
      const errText = await response.text();
      throw new Error(`LLM API error (${response.status}): ${errText.slice(0, 400)}`);
    }

    const payload = (await response.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };

    const rawText = payload.choices?.[0]?.message?.content ?? "";
    if (!rawText) {
      throw new Error("OpenAI-compatible LLM returned an empty response.");
    }

    const clips = parseAndAnchorClips(rawText, request.segments, request.maxClips ?? 10);
    return {
      provider: this.id,
      model: this.model,
      clips,
    };
  }
}
