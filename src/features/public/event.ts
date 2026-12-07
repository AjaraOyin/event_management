import "server-only";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import { SLUG_RE } from "@/lib/slug";

/**
 * An event as the public page needs it. RLS decides visibility: anyone sees
 * published/completed/cancelled events of public orgs; event managers also see
 * their drafts (the page shows a "preview" banner then). The online link is
 * deliberately not selected: it's only sent to registered people.
 */
export const getPublicEvent = cache(async (slug: string) => {
  if (!SLUG_RE.test(slug) || slug.length > 80) return null;
  const supabase = await createClient();
  const { data } = await supabase
    .from("events")
    .select(
      "id, org_id, slug, title, description_html, content_locale, translations, category, tags, starts_at, ends_at, timezone, location_type, venue, address, cover_path, capacity, confirmed_count, waitlist_count, is_full, waitlist_enabled, registration_mode, registration_opens_at, registration_deadline, allow_walk_ins, contact_name, contact_email, status, cancel_reason, group:groups(name, slug, color), org:organizations!inner(id, name, slug, logo_url, primary_color, timezone, allowed_email_domains)",
    )
    .eq("slug", slug)
    .maybeSingle();
  return data;
});

export type PublicEvent = NonNullable<Awaited<ReturnType<typeof getPublicEvent>>>;

export type RegistrationWindow = "open" | "notYetOpen" | "closed" | "ended" | "cancelled" | "notPublished";

/** Whether registration is possible right now, and if not, why. */
export function registrationWindow(e: Pick<PublicEvent, "status" | "registration_opens_at" | "registration_deadline" | "ends_at">, now = new Date()): RegistrationWindow {
  if (e.status === "cancelled") return "cancelled";
  if (e.status !== "published") return e.status === "completed" ? "ended" : "notPublished";
  if (new Date(e.ends_at) < now) return "ended";
  if (e.registration_opens_at && now < new Date(e.registration_opens_at)) return "notYetOpen";
  if (e.registration_deadline && now > new Date(e.registration_deadline)) return "closed";
  return "open";
}
