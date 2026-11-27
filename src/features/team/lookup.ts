import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { sha256 } from "@/lib/tokens";

export type InviteState = "valid" | "notFound" | "expired" | "revoked" | "accepted";

/**
 * Looks an invite up by its raw token (we only store the hash). Uses the
 * service role because the invitee isn't a member yet, so RLS hides it.
 * Returns only what the accept page needs to show.
 */
export async function lookupInvite(token: string) {
  if (!/^[A-Za-z0-9_-]{20,100}$/.test(token)) return { state: "notFound" as const };

  const { data: inv } = await createAdminClient()
    .from("invites")
    .select(
      "id, email, full_name, role, locale, expires_at, accepted_at, accepted_by, revoked_at, org:organizations!inner(id, name, slug, logo_url, primary_color), inviter:profiles!invites_invited_by_fkey(full_name, email), invite_groups(group:groups(name))",
    )
    .eq("token_hash", sha256(token))
    .maybeSingle();

  if (!inv) return { state: "notFound" as const };

  const state: InviteState = inv.revoked_at
    ? "revoked"
    : inv.accepted_at
      ? "accepted"
      : new Date(inv.expires_at) < new Date()
        ? "expired"
        : "valid";

  return {
    state,
    invite: {
      email: inv.email,
      name: inv.full_name,
      role: inv.role,
      acceptedBy: inv.accepted_by,
      org: inv.org,
      inviterName: inv.inviter?.full_name || inv.inviter?.email?.split("@")[0] || null,
      groupNames: inv.invite_groups.map((g) => g.group?.name).filter(Boolean) as string[],
    },
  };
}
