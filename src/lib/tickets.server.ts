import "server-only";
import { publicEnv } from "@/lib/env.public";
import { serverEnv } from "@/lib/env.server";
import { createAdminClient } from "@/lib/supabase/admin";
import { parseToken, signToken, ticketCode, verifyToken, type TokenPurpose } from "./tickets";

type RegRef = { id: string; token_version: number };

export const tokenFor = (purpose: TokenPurpose, reg: RegRef) => signToken(serverEnv().TOKEN_SECRET, purpose, reg);

export function registrationLinks(slug: string, reg: RegRef) {
  const base = publicEnv.NEXT_PUBLIC_SITE_URL;
  return {
    ticket: `${base}/e/${slug}/ticket/${tokenFor("ticket", reg)}`,
    cancel: `${base}/e/${slug}/cancel/${tokenFor("cancel", reg)}`,
    confirm: `${base}/e/${slug}/confirm/${tokenFor("confirm", reg)}`,
    feedback: `${base}/e/${slug}/feedback/${tokenFor("feedback", reg)}`,
  };
}

/**
 * Resolves a signed link to its registration (with event + org), or null if
 * the token is malformed, forged, or was revoked by a version bump.
 */
export async function registrationFromToken(purpose: TokenPurpose, token: string) {
  const parsed = parseToken(token);
  if (!parsed) return null;
  const { data: reg } = await createAdminClient()
    .from("registrations")
    .select(
      "*, event:events!inner(id, org_id, slug, title, starts_at, ends_at, timezone, status, location_type, venue, address, online_url, cover_path, description_html, capacity, confirmed_count, checkin_method, contact_name, contact_email, org:organizations!inner(id, name, slug, primary_color, logo_url))",
    )
    .eq("id", parsed.id)
    .maybeSingle();
  if (!reg || !verifyToken(serverEnv().TOKEN_SECRET, purpose, parsed.signature, reg)) return null;
  return reg;
}

export const ticketCodeFor = (reg: RegRef) => ticketCode(serverEnv().TOKEN_SECRET, reg);
