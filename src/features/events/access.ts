import "server-only";
import { cache } from "react";
import { getOrgContext, type OrgContext } from "@/lib/org/context";
import { createClient } from "@/lib/supabase/server";
import type { Tables } from "@/types/database";

export type ManagedEvent = Tables<"events"> & {
  group: { id: string; name: string; color: string | null } | null;
};

/**
 * Loads an event the current user may manage (admin of its org, owner, or
 * co-moderator), or null. Published events are publicly readable via RLS, so
 * "can read" is not enough: this checks management explicitly.
 */
export const getManagedEvent = cache(async (eventId: string): Promise<{ ctx: OrgContext; event: ManagedEvent; isComod: boolean } | null> => {
  if (!/^[0-9a-f-]{36}$/i.test(eventId)) return null;
  const ctx = await getOrgContext();
  if (!ctx) return null;

  const supabase = await createClient();
  const { data: event } = await supabase
    .from("events")
    .select("*, group:groups(id, name, color)")
    .eq("id", eventId)
    .maybeSingle();
  if (!event || event.org_id !== ctx.org.id) return null;

  let isComod = false;
  if (ctx.role !== "admin" && event.owner_id !== ctx.user.id) {
    const { data } = await supabase
      .from("event_comoderators")
      .select("user_id")
      .eq("event_id", eventId)
      .eq("user_id", ctx.user.id)
      .maybeSingle();
    if (!data) return null;
    isComod = true;
  }
  return { ctx, event: event as ManagedEvent, isComod };
});

/** Admins and owners can delete/cancel; co-moderators can edit and run check-in. */
export function canDelete(ctx: OrgContext, event: Pick<Tables<"events">, "owner_id">) {
  return ctx.role === "admin" || event.owner_id === ctx.user.id;
}

/** Groups the user may create events for: all active groups (admin) or their own. */
export async function eventGroupsFor(ctx: OrgContext) {
  const supabase = await createClient();
  if (ctx.role === "admin") {
    const { data } = await supabase.from("groups").select("id, name").eq("org_id", ctx.org.id).is("archived_at", null).order("name");
    return data ?? [];
  }
  const { data } = await supabase
    .from("group_moderators")
    .select("group:groups!inner(id, name, org_id, archived_at)")
    .eq("user_id", ctx.user.id)
    .eq("group.org_id", ctx.org.id)
    .is("group.archived_at", null);
  return (data ?? []).map((r) => ({ id: r.group.id, name: r.group.name })).sort((a, b) => a.name.localeCompare(b.name));
}
