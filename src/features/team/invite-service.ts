import "server-only";
import { logAudit } from "@/lib/audit";
import { displayName, type SessionUser } from "@/lib/auth/session";
import { sendEmail } from "@/lib/email";
import { inviteEmail } from "@/lib/email/templates/invite";
import { publicEnv } from "@/lib/env.public";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { randomToken, sha256 } from "@/lib/tokens";
import { INVITE_TTL_DAYS, type BulkInviteRowResult } from "./schema";

/** Who is inviting, into which org. Callers must have checked admin rights. */
export type InviterContext = {
  user: SessionUser;
  org: { id: string; name: string; primary_color: string; logo_url: string | null };
};

type InviteCore = { email: string; name: string | null; role: "admin" | "moderator"; groupIds: string[]; locale: "en" | "fr" };

/** Is this email already staff in the org? (Profiles of non-staff aren't visible via RLS, so use the admin client.) */
export async function isAlreadyMember(orgId: string, email: string) {
  const admin = createAdminClient();
  const { data } = await admin
    .from("profiles")
    .select("id, memberships!inner(org_id)")
    .eq("email", email)
    .eq("memberships.org_id", orgId)
    .maybeSingle();
  return Boolean(data);
}

export async function deliverInvite(ctx: InviterContext, invite: { id: string; email: string; name: string | null; role: "admin" | "moderator"; locale: "en" | "fr" }, token: string, groupIds: string[]) {
  const supabase = await createClient();
  const { data: groups } = groupIds.length
    ? await supabase.from("groups").select("name").in("id", groupIds).eq("org_id", ctx.org.id)
    : { data: [] as { name: string }[] };

  return sendEmail({
    type: "moderator_invite",
    orgId: ctx.org.id,
    locale: invite.locale,
    priority: 1,
    message: inviteEmail({
      locale: invite.locale,
      to: { email: invite.email, name: invite.name },
      brand: { orgName: ctx.org.name, color: ctx.org.primary_color, logoUrl: ctx.org.logo_url },
      inviterName: displayName(ctx.user),
      role: invite.role,
      groupNames: (groups ?? []).map((g) => g.name),
      url: new URL(`/invite/${token}`, publicEnv.NEXT_PUBLIC_SITE_URL).toString(),
      expiresInDays: INVITE_TTL_DAYS,
    }),
  });
}

/** Creates the invite row (as the admin, so RLS applies) and emails the link. */
export async function createAndSend(ctx: InviterContext, input: InviteCore): Promise<BulkInviteRowResult["status"]> {
  if (await isAlreadyMember(ctx.org.id, input.email)) return "alreadyMember";

  const supabase = await createClient();
  const token = randomToken();
  const { data: invite, error } = await supabase
    .from("invites")
    .insert({
      org_id: ctx.org.id,
      email: input.email,
      full_name: input.name,
      role: input.role,
      locale: input.locale,
      token_hash: sha256(token),
      invited_by: ctx.user.id,
      expires_at: new Date(Date.now() + INVITE_TTL_DAYS * 86_400_000).toISOString(),
    })
    .select("id, email, full_name, role, locale")
    .single();
  if (error) return error.code === "23505" ? "alreadyInvited" : "failed";

  if (input.groupIds.length) {
    // only groups of this org (RLS + the explicit filter)
    const { data: valid } = await supabase.from("groups").select("id").in("id", input.groupIds).eq("org_id", ctx.org.id);
    if (valid?.length) await supabase.from("invite_groups").insert(valid.map((g) => ({ invite_id: invite.id, group_id: g.id })));
  }

  const sent = await deliverInvite(ctx, { ...invite, name: invite.full_name }, token, input.groupIds);
  await logAudit({
    orgId: ctx.org.id, actorId: ctx.user.id, action: "invite.create", entityType: "invites", entityId: invite.id,
    metadata: { email: input.email, role: input.role, groups: input.groupIds.length, email_status: sent.status },
  });
  if (sent.status === "queued") return "emailQueued";
  if (sent.status === "failed") return "failed";
  return "invited";
}

