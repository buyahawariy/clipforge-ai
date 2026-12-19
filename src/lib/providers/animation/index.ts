import type { AnimationProviderId } from "@/lib/types";
import type { AnimationProvider } from "../types";
import { LumaModifyVideoProvider } from "./luma";
import { RunwayVideoToVideoProvider } from "./runway";

export function getAnimationProvider(id: AnimationProviderId): AnimationProvider {
  if (id === "runway") return new RunwayVideoToVideoProvider();
  return new LumaModifyVideoProvider();
}

export function listAnimationProviders(): AnimationProvider[] {
  return [new LumaModifyVideoProvider(), new RunwayVideoToVideoProvider()];
}
