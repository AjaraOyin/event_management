import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { Database } from "@/types/database";

export type OrgRole = Database["public"]["Enums"]["org_role"];

export type SessionUser = {
  id: string;
  email: string;
  fullName: string | null;
  avatarUrl: string | null;
  locale: "en" | "fr" | null;
  isPlatformAdmin: boolean;
};

export type StaffMembership = {
  role: OrgRole;
  org: { id: string; name: string; slug: string; logo_url: string | null; primary_color: string };
};

/**
 * The signed-in user, verified via getClaims() (checks the JWT signature),
 * or null. Cached per request so many components can call it.
 */
export const getCurrentUser = cache(async (): Promise<SessionUser | null> => {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const userId = data?.claims?.sub;
  if (!userId) return null;

  const { data: profile } = await supabase
    .from("profiles")
    .select("id, email, full_name, avatar_url, locale, is_platform_admin")
    .eq("id", userId)
    .single();
  if (!profile) return null;

  return {
    id: profile.id,
    email: profile.email,
    fullName: profile.full_name,
    avatarUrl: profile.avatar_url,
    locale: profile.locale,
    isPlatformAdmin: profile.is_platform_admin,
  };
});

/** Orgs where the current user is admin or moderator. */
export const getStaffMemberships = cache(async (): Promise<StaffMembership[]> => {
  const user = await getCurrentUser();
  if (!user) return [];
  const supabase = await createClient();
  const { data } = await supabase
    .from("memberships")
    .select("role, org:organizations!inner(id, name, slug, logo_url, primary_color)")
    .eq("user_id", user.id)
    .order("created_at");
  return (data ?? []) as StaffMembership[];
});

/** For pages that need a user: redirects to /login (and back) otherwise. */
export async function requireUser(nextPath: string): Promise<SessionUser> {
  const user = await getCurrentUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(nextPath)}`);
  return user;
}

export function displayName(user: Pick<SessionUser, "fullName" | "email">) {
  return user.fullName?.trim() || user.email.split("@")[0];
}
