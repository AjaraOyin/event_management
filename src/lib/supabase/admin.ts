import "server-only";
import { createClient } from "@supabase/supabase-js";
import { publicEnv } from "@/lib/env.public";
import { serverEnv } from "@/lib/env.server";
import type { Database } from "@/types/database";

/**
 * Service-role client: BYPASSES RLS. Server-only (the "server-only" import
 * makes the build fail if a client component imports this file).
 * Use only after the caller's permissions have been checked in code, or for
 * flows with no signed-in user (open registration, token links, cron).
 */
export function createAdminClient() {
  return createClient<Database>(publicEnv.NEXT_PUBLIC_SUPABASE_URL, serverEnv().SUPABASE_SECRET_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
