export interface AppSetupStatus {
  supabaseConfigured: boolean;
  supabaseAdminConfigured: boolean;
  llmConfigured: boolean;
  llmProvider: "gemini" | "openai_compatible" | "none";
  lumaConfigured: boolean;
  runwayConfigured: boolean;
  demoPreviewAllowed: boolean;
  missingClientKeys: string[];
  missingServerKeys: string[];
}

export function isPublicSupabaseConfigured(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() &&
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim()
  );
}

export function getPublicConfig() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() ?? "";
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim() ?? "";
  const appUrl = process.env.NEXT_PUBLIC_APP_URL?.trim() ?? "http://localhost:3000";
  const allowDemoPreview = process.env.NEXT_PUBLIC_ALLOW_DEMO_PREVIEW !== "false";

  return {
    supabaseUrl,
    supabaseAnonKey,
    appUrl,
    allowDemoPreview,
    supabaseConfigured: Boolean(supabaseUrl && supabaseAnonKey),
  };
}

export function getServerSetupStatus(): AppSetupStatus {
  const pub = getPublicConfig();
  const hasServiceRole = Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY?.trim());
  const rawLlmProvider = (process.env.LLM_PROVIDER?.trim().toLowerCase() ?? "gemini") as
    | "gemini"
    | "openai_compatible";
  const hasGemini = Boolean(process.env.GEMINI_API_KEY?.trim());
  const hasOpenAiCompat = Boolean(
    process.env.LLM_API_KEY?.trim() && process.env.LLM_BASE_URL?.trim()
  );
  const llmConfigured =
    rawLlmProvider === "openai_compatible" ? hasOpenAiCompat : hasGemini || hasOpenAiCompat;
  const llmProvider: AppSetupStatus["llmProvider"] = llmConfigured
    ? rawLlmProvider === "openai_compatible" && hasOpenAiCompat
      ? "openai_compatible"
      : hasGemini
        ? "gemini"
        : "openai_compatible"
    : "none";

  const lumaConfigured = Boolean(process.env.LUMA_API_KEY?.trim());
  const runwayConfigured = Boolean(process.env.RUNWAY_API_KEY?.trim());

  const missingClientKeys: string[] = [];
  if (!pub.supabaseUrl) missingClientKeys.push("NEXT_PUBLIC_SUPABASE_URL");
  if (!pub.supabaseAnonKey) missingClientKeys.push("NEXT_PUBLIC_SUPABASE_ANON_KEY");

  const missingServerKeys: string[] = [];
  if (!hasServiceRole) missingServerKeys.push("SUPABASE_SERVICE_ROLE_KEY");
  if (!llmConfigured) missingServerKeys.push("GEMINI_API_KEY (or LLM_BASE_URL + LLM_API_KEY)");
  if (!lumaConfigured) missingServerKeys.push("LUMA_API_KEY");

  return {
    supabaseConfigured: pub.supabaseConfigured,
    supabaseAdminConfigured: hasServiceRole,
    llmConfigured,
    llmProvider,
    lumaConfigured,
    runwayConfigured,
    demoPreviewAllowed: pub.allowDemoPreview,
    missingClientKeys,
    missingServerKeys,
  };
}
