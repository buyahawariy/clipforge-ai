import type { LLMClipProvider } from "../types";
import { GeminiClipProvider } from "./gemini";
import { OpenAICompatibleClipProvider } from "./openai-compatible";

export function getLLMClipProvider(): LLMClipProvider {
  const preferred = (process.env.LLM_PROVIDER?.trim().toLowerCase() ?? "gemini");
  const gemini = new GeminiClipProvider();
  const openai = new OpenAICompatibleClipProvider();

  if (preferred === "openai_compatible") {
    return openai.isConfigured() ? openai : gemini.isConfigured() ? gemini : openai;
  }
  return gemini.isConfigured() ? gemini : openai.isConfigured() ? openai : gemini;
}
