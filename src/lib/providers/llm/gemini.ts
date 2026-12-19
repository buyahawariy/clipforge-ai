import type { ClipSelectionRequest, ClipSelectionResponse, LLMClipProvider } from "../types";
import {
  CLIP_SELECTION_SYSTEM_PROMPT,
  buildClipSelectionUserPrompt,
  parseAndAnchorClips,
} from "./prompts";

export class GeminiClipProvider implements LLMClipProvider {
  readonly id = "gemini";
  readonly model: string;
  private readonly apiKey: string;

  constructor(options?: { apiKey?: string; model?: string }) {
    this.apiKey = options?.apiKey ?? process.env.GEMINI_API_KEY?.trim() ?? "";
    this.model = options?.model ?? process.env.GEMINI_MODEL?.trim() ?? "gemini-2.5-flash";
  }

  isConfigured(): boolean {
    return this.apiKey.length > 0;
  }

  async selectClips(request: ClipSelectionRequest): Promise<ClipSelectionResponse> {
    if (!this.isConfigured()) {
      throw new Error("GEMINI_API_KEY is not configured.");
    }

    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(this.model)}:generateContent?key=${encodeURIComponent(this.apiKey)}`;
    const userPrompt = buildClipSelectionUserPrompt({
      segments: request.segments,
      minClips: request.minClips,
      maxClips: request.maxClips,
      videoTitle: request.videoTitle,
    });

    const response = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        systemInstruction: {
          parts: [{ text: CLIP_SELECTION_SYSTEM_PROMPT }],
        },
        contents: [
          {
            role: "user",
            parts: [{ text: userPrompt }],
          },
        ],
        generationConfig: {
          temperature: 0.3,
          responseMimeType: "application/json",
        },
      }),
    });

    if (!response.ok) {
      const errText = await response.text();
      throw new Error(`Gemini API error (${response.status}): ${errText.slice(0, 400)}`);
    }

    const payload = (await response.json()) as {
      candidates?: Array<{
        content?: { parts?: Array<{ text?: string }> };
      }>;
    };

    const rawText = payload.candidates?.[0]?.content?.parts?.[0]?.text ?? "";
    if (!rawText) {
      throw new Error("Gemini returned an empty response.");
    }

    const clips = parseAndAnchorClips(rawText, request.segments, request.maxClips ?? 10);
    return {
      provider: this.id,
      model: this.model,
      clips,
    };
  }
}
