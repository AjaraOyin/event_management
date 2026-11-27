"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { fail, type ActionResult } from "@/lib/action-result";
import { getCurrentUser } from "@/lib/auth/session";
import { ACTIVE_ORG_COOKIE } from "@/lib/org/constants";
import { createAdminClient } from "@/lib/supabase/admin";
import { sha256 } from "@/lib/tokens";

type AcceptError = "notFound" | "expired" | "revoked" | "already_accepted" | "email_mismatch";

/**
 * Accepts an invite for the signed-in user. The email check happens inside
 * the database function, against the email Supabase Auth verified at sign-in.
 */
export async function acceptInvite(token: string): Promise<ActionResult | { ok: false; error: AcceptError }> {
  const user = await getCurrentUser();
  if (!user) return fail("forbidden");
  if (!/^[A-Za-z0-9_-]{20,100}$/.test(token)) return { ok: false, error: "notFound" };

  const admin = createAdminClient();
  const { data: result, error } = await admin.rpc("accept_invite", {
    p_token_hash: sha256(token),
    p_user_id: user.id,
    p_email: user.email,
  });
  if (error) {
    console.error("[invite] accept failed:", error.message);
    return fail("generic");
  }
  if (result !== "ok") return { ok: false, error: (result === "not_found" ? "notFound" : result) as AcceptError };

  // Land in the org they just joined
  const { data: inv } = await admin.from("invites").select("org_id").eq("token_hash", sha256(token)).single();
  if (inv) (await cookies()).set(ACTIVE_ORG_COOKIE, inv.org_id, { path: "/", sameSite: "lax", maxAge: 60 * 60 * 24 * 365 });
  redirect("/dashboard?welcome=1");
}
