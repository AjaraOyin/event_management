"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { fail, fromPgError, ok, type ActionResult } from "@/lib/action-result";
import { logAudit } from "@/lib/audit";
import { emailQuota } from "@/lib/email";
import { getAdminContext } from "@/lib/org/context";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { randomToken, sha256 } from "@/lib/tokens";
import { createAndSend, deliverInvite } from "./invite-service";
import { bulkInviteSchema, INVITE_TTL_DAYS, inviteSchema, type BulkInviteRowResult, type InviteInput } from "./schema";

const PATH = "/dashboard/moderators";

export async function inviteMember(input: InviteInput): Promise<ActionResult<{ status: BulkInviteRowResult["status"] }>> {
  const ctx = await getAdminContext();
  if (!ctx) return fail("forbidden");
  const parsed = inviteSchema.safeParse(input);
  if (!parsed.success) return fail("invalid");

  const status = await createAndSend(ctx, { ...parsed.data, name: parsed.data.name || null });
  revalidatePath(PATH);
  if (status === "alreadyMember") return fail("alreadyMember");
  if (status === "alreadyInvited") return fail("alreadyInvited");
  if (status === "failed") return fail("emailFailed");
  return ok({ status });
}

export async function bulkInvite(input: z.input<typeof bulkInviteSchema>): Promise<ActionResult<{ results: BulkInviteRowResult[] }>> {
  const ctx = await getAdminContext();
  if (!ctx) return fail("forbidden");
  const parsed = bulkInviteSchema.safeParse(input);
  if (!parsed.success) return fail("invalid");

  // Don't start a batch the email quota can't finish
  const quota = await emailQuota();
  if (parsed.data.invites.length > quota.remaining) {
    return fail("quota", { detail: { needed: parsed.data.invites.length, remaining: quota.remaining } });
  }

  const results: BulkInviteRowResult[] = [];
  for (const inv of parsed.data.invites) {
    const status = await createAndSend(ctx, { email: inv.email, name: inv.name, role: "moderator", groupIds: inv.groupIds, locale: parsed.data.locale });
    results.push({ email: inv.email, status });
  }
  await logAudit({
    orgId: ctx.org.id, actorId: ctx.user.id, action: "invite.bulk", entityType: "invites",
    metadata: { total: results.length, invited: results.filter((r) => r.status === "invited").length },
  });
  revalidatePath(PATH);
  return ok({ results });
}

/** New link (old one stops working) + fresh 7-day expiry. */
export async function resendInvite(inviteId: string): Promise<ActionResult> {
  const ctx = await getAdminContext();
  if (!ctx) return fail("forbidden");
  if (!z.uuid().safeParse(inviteId).success) return fail("invalid");

  const supabase = await createClient();
  const token = randomToken();
  const { data: invite, error } = await supabase
    .from("invites")
    .update({ token_hash: sha256(token), expires_at: new Date(Date.now() + INVITE_TTL_DAYS * 86_400_000).toISOString() })
    .eq("id", inviteId)
    .eq("org_id", ctx.org.id)
    .is("accepted_at", null)
    .is("revoked_at", null)
    .select("id, email, full_name, role, locale, invite_groups(group_id)")
    .maybeSingle();
  if (error) return fail(fromPgError(error));
  if (!invite) return fail("notFound");

  const sent = await deliverInvite(ctx, { ...invite, name: invite.full_name }, token, invite.invite_groups.map((g) => g.group_id));
  await logAudit({ orgId: ctx.org.id, actorId: ctx.user.id, action: "invite.resend", entityType: "invites", entityId: invite.id, metadata: { email: invite.email } });
  revalidatePath(PATH);
  return sent.status === "failed" ? fail("emailFailed") : ok(undefined);
}

export async function revokeInvite(inviteId: string): Promise<ActionResult> {
  const ctx = await getAdminContext();
  if (!ctx) return fail("forbidden");
  if (!z.uuid().safeParse(inviteId).success) return fail("invalid");

  const supabase = await createClient();
  const { error, count } = await supabase
    .from("invites")
    .update({ revoked_at: new Date().toISOString() }, { count: "exact" })
    .eq("id", inviteId)
    .eq("org_id", ctx.org.id)
    .is("accepted_at", null);
  if (error) return fail(fromPgError(error));
  if (!count) return fail("notFound");

  await logAudit({ orgId: ctx.org.id, actorId: ctx.user.id, action: "invite.revoke", entityType: "invites", entityId: inviteId });
  revalidatePath(PATH);
  return ok(undefined);
}

/** Replaces the set of groups a staff member moderates. */
export async function setMemberGroups(userId: string, groupIds: string[]): Promise<ActionResult> {
  const ctx = await getAdminContext();
  if (!ctx) return fail("forbidden");
  const parsed = z.object({ userId: z.uuid(), groupIds: z.array(z.uuid()).max(100) }).safeParse({ userId, groupIds });
  if (!parsed.success) return fail("invalid");

  const supabase = await createClient();
  const { data: orgGroups } = await supabase.from("groups").select("id").eq("org_id", ctx.org.id);
  const orgGroupIds = new Set((orgGroups ?? []).map((g) => g.id));
  const wanted = new Set(parsed.data.groupIds.filter((id) => orgGroupIds.has(id)));

  const { data: current } = await supabase
    .from("group_moderators")
    .select("group_id")
    .eq("user_id", parsed.data.userId)
    .in("group_id", [...orgGroupIds]);
  const have = new Set((current ?? []).map((r) => r.group_id));

  const toRemove = [...have].filter((id) => !wanted.has(id));
  const toAdd = [...wanted].filter((id) => !have.has(id));

  if (toRemove.length) {
    const { error } = await supabase.from("group_moderators").delete().eq("user_id", parsed.data.userId).in("group_id", toRemove);
    if (error) return fail(fromPgError(error));
  }
  if (toAdd.length) {
    const { error } = await supabase.from("group_moderators").insert(toAdd.map((group_id) => ({ group_id, user_id: parsed.data.userId })));
    if (error) return fail(fromPgError(error));
  }

  await logAudit({
    orgId: ctx.org.id, actorId: ctx.user.id, action: "moderator.groups", entityType: "profiles", entityId: parsed.data.userId,
    metadata: { added: toAdd, removed: toRemove },
  });
  revalidatePath(PATH);
  return ok(undefined);
}

/**
 * Removes a moderator from the org. Their events stay, and ownership moves
 * to `newOwnerId` (an admin or another moderator the admin picks).
 */
export async function removeModerator(userId: string, newOwnerId: string): Promise<ActionResult<{ movedEvents: number }>> {
  const ctx = await getAdminContext();
  if (!ctx) return fail("forbidden");
  const parsed = z.object({ userId: z.uuid(), newOwnerId: z.uuid() }).safeParse({ userId, newOwnerId });
  if (!parsed.success || parsed.data.userId === parsed.data.newOwnerId) return fail("invalid");

  const supabase = await createClient();
  const { data: members } = await supabase
    .from("memberships")
    .select("user_id, role")
    .eq("org_id", ctx.org.id)
    .in("user_id", [parsed.data.userId, parsed.data.newOwnerId]);
  const target = members?.find((m) => m.user_id === parsed.data.userId);
  const heir = members?.find((m) => m.user_id === parsed.data.newOwnerId);
  if (!target || target.role !== "moderator" || !heir) return fail("invalid");

  const { count: movedEvents } = await supabase
    .from("events")
    .select("id", { count: "exact", head: true })
    .eq("org_id", ctx.org.id)
    .eq("owner_id", parsed.data.userId);

  // Service-only DB function: does the hand-off and removal in one transaction
  const { error } = await createAdminClient().rpc("remove_moderator", {
    p_org: ctx.org.id,
    p_user: parsed.data.userId,
    p_new_owner: parsed.data.newOwnerId,
  });
  if (error) return fail(fromPgError(error));

  await logAudit({
    orgId: ctx.org.id, actorId: ctx.user.id, action: "moderator.remove", entityType: "profiles", entityId: parsed.data.userId,
    metadata: { new_owner: parsed.data.newOwnerId, moved_events: movedEvents ?? 0 },
  });
  revalidatePath(PATH);
  return ok({ movedEvents: movedEvents ?? 0 });
}
