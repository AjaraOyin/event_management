import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Json } from "@/types/database";

/**
 * App-level audit entries for things triggers can't see (invites sent,
 * exports, moderator hand-offs). Row changes on events/groups/memberships
 * are logged automatically by Postgres triggers.
 */
export async function logAudit(entry: {
  orgId: string;
  actorId: string;
  action: string;
  entityType: string;
  entityId?: string | null;
  metadata?: Json;
}) {
  const { error } = await createAdminClient().from("audit_log").insert({
    org_id: entry.orgId,
    actor_id: entry.actorId,
    action: entry.action,
    entity_type: entry.entityType,
    entity_id: entry.entityId ?? null,
    metadata: entry.metadata ?? {},
  });
  // Never fail the user's action because the audit write failed, but make it loud.
  if (error) console.error("[audit] failed to write", entry.action, error.message);
}
