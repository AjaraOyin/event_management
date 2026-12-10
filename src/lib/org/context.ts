import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getCurrentUser, getStaffMemberships, type OrgRole, type SessionUser } from "@/lib/auth/session";
import type { Tables } from "@/types/database";
import { ACTIVE_ORG_COOKIE } from "./constants";

export type ActiveOrg = Pick<
  Tables<"organizations">,
  | "id" | "name" | "slug" | "logo_url" | "primary_color" | "timezone" | "default_locale"
  | "default_registration_mode" | "allowed_email_domains" | "require_event_approval" | "is_public"
  | "group_label_singular" | "group_label_plural"
>;

export type OrgContext = {
  user: SessionUser;
  org: ActiveOrg;
  /** Platform owners act as admin in every org. */
  role: OrgRole;
  /** All orgs this user can switch between. */
  orgs: { id: string; name: string; slug: string; role: OrgRole }[];
};

const ORG_COLUMNS =
  "id, name, slug, logo_url, primary_color, timezone, default_locale, default_registration_mode, allowed_email_domains, require_event_approval, is_public, group_label_singular, group_label_plural";

/**
 * Resolves the dashboard's active organization for the current user,
 * or null if they aren't staff anywhere. Cached per request.
 */
export const getOrgContext = cache(async (): Promise<OrgContext | null> => {
  const user = await getCurrentUser();
  if (!user) return null;

  const supabase = await createClient();
  let orgs: OrgContext["orgs"];
  if (user.isPlatformAdmin) {
    const { data } = await supabase.from("organizations").select("id, name, slug").order("name");
    orgs = (data ?? []).map((o) => ({ ...o, role: "admin" as const }));
  } else {
    orgs = (await getStaffMemberships()).map((m) => ({ id: m.org.id, name: m.org.name, slug: m.org.slug, role: m.role }));
  }
  if (orgs.length === 0) return null;

  const wanted = (await cookies()).get(ACTIVE_ORG_COOKIE)?.value;
  const active = orgs.find((o) => o.id === wanted) ?? orgs[0];

  const { data: org } = await supabase.from("organizations").select(ORG_COLUMNS).eq("id", active.id).single();
  if (!org) return null;

  return { user, org, role: active.role, orgs };
});

/** For dashboard pages: requires a staff member, else sends them away. */
export async function requireStaff(nextPath: string): Promise<OrgContext> {
  const user = await getCurrentUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(nextPath)}`);
  const ctx = await getOrgContext();
  // A platform owner with no organization yet goes to the page that creates one
  if (!ctx) redirect(user.isPlatformAdmin ? "/dashboard/platform" : "/dashboard");
  return ctx;
}

/**
 * For admin-only pages and actions. Returns null for moderators so the page
 * can render an "admins only" state. Postgres RLS enforces the same rule.
 */
export async function getAdminContext(): Promise<OrgContext | null> {
  const ctx = await getOrgContext();
  return ctx && ctx.role === "admin" ? ctx : null;
}

/** The org's own word for "group" (e.g. Club / Clubs, Team / Équipes). */
export function groupLabel(org: Pick<ActiveOrg, "group_label_singular" | "group_label_plural">, locale: string, plural = true) {
  const labels = (plural ? org.group_label_plural : org.group_label_singular) as Record<string, string> | null;
  return labels?.[locale] || labels?.en || (plural ? "Groups" : "Group");
}
