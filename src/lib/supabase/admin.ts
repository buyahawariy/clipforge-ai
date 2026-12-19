import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/**
 * Server-only admin client using SUPABASE_SERVICE_ROLE_KEY.
 * Used exclusively inside API route handlers for idempotent credit RPCs,
 * signed URL generation, and webhook processing.
 */
export function createSupabaseAdminClient(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !serviceKey) return null;

  return createClient(url, serviceKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}
