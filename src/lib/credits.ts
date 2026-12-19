import type { AnimationProviderId, CreditCostsConfig } from "./types";

export const DEFAULT_CREDIT_COSTS: CreditCostsConfig = {
  signup_bonus_credits: 50,
  transcribe_per_minute: 1,
  ai_clip_finder: 2,
  export_clip_mp4: 2,
  animate_luma_ray_2_per_sec: 4,
  animate_luma_ray_flash_2_per_sec: 2,
  animate_runway_per_sec: 5,
};

export function estimateTranscriptionCost(
  durationSeconds: number,
  costs: CreditCostsConfig = DEFAULT_CREDIT_COSTS
): number {
  const minutes = Math.max(1, Math.ceil(Math.max(1, durationSeconds) / 60));
  return minutes * Math.max(0, costs.transcribe_per_minute);
}

export function estimateClipFinderCost(costs: CreditCostsConfig = DEFAULT_CREDIT_COSTS): number {
  return Math.max(0, costs.ai_clip_finder);
}

export function estimateExportCost(costs: CreditCostsConfig = DEFAULT_CREDIT_COSTS): number {
  return Math.max(0, costs.export_clip_mp4);
}

export function estimateAnimationCost(
  provider: AnimationProviderId,
  model: string,
  durationSeconds: number,
  costs: CreditCostsConfig = DEFAULT_CREDIT_COSTS
): number {
  const secs = Math.max(1, Math.ceil(durationSeconds));
  if (provider === "luma") {
    const rate =
      model === "ray-2"
        ? costs.animate_luma_ray_2_per_sec
        : costs.animate_luma_ray_flash_2_per_sec;
    return secs * Math.max(0, rate);
  }
  return secs * Math.max(0, costs.animate_runway_per_sec);
}
