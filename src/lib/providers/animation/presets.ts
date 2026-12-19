export interface AnimationStylePreset {
  key: string;
  label: string;
  description: string;
  prompt: string;
  recommendedMode: "adhere_2" | "flex_1" | "flex_2" | "reimagine_1";
  swatchGradient: string;
}

export const ANIMATION_STYLE_PRESETS: AnimationStylePreset[] = [
  {
    key: "japanese-anime",
    label: "Japanese Anime",
    description: "Crisp cel shading, expressive linework, luminous skies & studio color grading.",
    prompt:
      "Transform into high-budget Japanese anime animation, clean ink lineart, crisp cel shading, expressive lighting, subtle film grain, preserve exact subject motion and framing.",
    recommendedMode: "flex_2",
    swatchGradient: "from-pink-500 via-purple-500 to-indigo-500",
  },
  {
    key: "2d-cartoon",
    label: "2D Cartoon",
    description: "Bold outlines, vibrant flat fills, playful Saturday-morning animation feel.",
    prompt:
      "Convert into modern 2D cartoon animation, bold dark outlines, vibrant saturated colors, clean expressive shapes, consistent character likeness and motion.",
    recommendedMode: "flex_2",
    swatchGradient: "from-amber-400 via-orange-500 to-rose-500",
  },
  {
    key: "3d-animated-film",
    label: "3D Animated Film",
    description: "Stylized theatrical 3D CGI with soft subsurface scattering and cinema lighting.",
    prompt:
      "Stylize as a theatrical 3D animated feature film, smooth stylized characters, soft global illumination, cinematic depth of field, rich PBR textures, maintain original camera movement.",
    recommendedMode: "reimagine_1",
    swatchGradient: "from-cyan-400 via-blue-500 to-violet-600",
  },
  {
    key: "flat-vector",
    label: "Flat Vector",
    description: "Geometric shapes, modern editorial illustration palette, minimal clean shadows.",
    prompt:
      "Re-render as sleek flat vector motion-graphics illustration, clean geometric forms, cohesive modern color palette, minimal soft gradients, crisp edges.",
    recommendedMode: "flex_2",
    swatchGradient: "from-emerald-400 via-teal-500 to-sky-500",
  },
  {
    key: "hand-drawn",
    label: "Hand-Drawn",
    description: "Charcoal and graphite sketchbook strokes with organic frame boil texture.",
    prompt:
      "Transform into hand-drawn pencil and ink animation on textured off-white sketch paper, expressive cross-hatching, warm minimal washes, authentic artistic motion.",
    recommendedMode: "adhere_2",
    swatchGradient: "from-stone-300 via-stone-500 to-neutral-700",
  },
  {
    key: "comic",
    label: "Comic Book",
    description: "Halftone dots, dramatic ink shadows, graphic-novel contrast & color pops.",
    prompt:
      "Stylize as a graphic novel comic book animation, bold black ink shadows, subtle halftone dot textures, punchy cinematic color contrast, sharp edge highlights.",
    recommendedMode: "flex_1",
    swatchGradient: "from-red-500 via-yellow-400 to-blue-600",
  },
  {
    key: "watercolor",
    label: "Watercolor",
    description: "Flowing pigment bleeds, delicate paper grain, dreamy soft painterly edges.",
    prompt:
      "Paint as a dreamy watercolor animated sequence, soft translucent pigment washes, organic paper texture, gentle color bleeding, poetic soft lighting.",
    recommendedMode: "flex_2",
    swatchGradient: "from-sky-300 via-rose-300 to-amber-200",
  },
  {
    key: "custom",
    label: "Custom Prompt",
    description: "Write your own art direction prompt from scratch.",
    prompt: "",
    recommendedMode: "flex_1",
    swatchGradient: "from-fuchsia-500 via-violet-500 to-cyan-500",
  },
];

export function getPresetByKey(key: string): AnimationStylePreset {
  return (
    ANIMATION_STYLE_PRESETS.find((p) => p.key === key) ??
    ANIMATION_STYLE_PRESETS[ANIMATION_STYLE_PRESETS.length - 1]
  );
}
