import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database";

/**
 * "Events I manage" for dashboard views.
 *
 * Why this exists: RLS lets *anyone* read published events (they're public on
 * the landing page), and Postgres ORs policies together. So "events I can
 * see" is wider than "events I manage". Dashboard lists, counters and exports
 * must apply this filter explicitly. Registrations, check-ins etc. are still
 * protected by RLS regardless (they use can_manage_event()).
 *
 *   admin of org  -> every event in that org
 *   moderator     -> events they own + events they co-moderate
 *   platform admin-> everything
 */
export type ManagedScope = {
  userId: string;
  isPlatformAdmin: boolean;
  adminOrgIds: string[];
};

export async function resolveManagedScope(
  supabase: SupabaseClient<Database>,
  userId: string,
  isPlatformAdmin: boolean,
): Promise<ManagedScope> {
  const { data } = await supabase.from("memberships").select("org_id, role").eq("user_id", userId);
  return {
    userId,
    isPlatformAdmin,
    adminOrgIds: (data ?? []).filter((m) => m.role === "admin").map((m) => m.org_id),
  };
}

/** PostgREST `or=(...)` filter string limiting events to the managed scope (null = no filter). */
export async function managedEventsFilter(
  supabase: SupabaseClient<Database>,
  scope: ManagedScope,
): Promise<string | null> {
  if (scope.isPlatformAdmin) return null;

  const { data: comod } = await supabase.from("event_comoderators").select("event_id").eq("user_id", scope.userId);
  const parts = [`owner_id.eq.${scope.userId}`];
  if (scope.adminOrgIds.length) parts.push(`org_id.in.(${scope.adminOrgIds.join(",")})`);
  if (comod?.length) parts.push(`id.in.(${comod.map((c) => c.event_id).join(",")})`);
  return parts.join(",");
}
