import "server-only";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import { dateWindow, type Filters } from "./filters";

export const PAGE_SIZE = 24;

export const CARD_COLUMNS =
  "id, slug, title, starts_at, ends_at, timezone, location_type, venue, cover_path, capacity, confirmed_count, is_full, waitlist_enabled, status, category, tags, content_locale, translations, group:groups(name, slug, color)";

export const getPublicOrg = cache(async (slug: string) => {
  const supabase = await createClient();
  const { data } = await supabase
    .from("organizations")
    .select("id, name, slug, logo_url, primary_color, timezone, group_label_plural, group_label_singular")
    .eq("slug", slug)
    .maybeSingle();
  return data;
});

/** Upcoming + ongoing published events of an org, with the landing filters applied. */
export async function listUpcoming(org: { id: string; timezone: string }, f: Filters) {
  const supabase = await createClient();
  const { start, end } = dateWindow(f, org.timezone);

  let groupId: string | null = null;
  if (f.group) {
    const { data } = await supabase.from("groups").select("id").eq("org_id", org.id).eq("slug", f.group).maybeSingle();
    if (!data) return { events: [], total: 0 };
    groupId = data.id;
  }

  let q = supabase
    .from("events")
    .select(CARD_COLUMNS, { count: "exact" })
    .eq("org_id", org.id)
    .eq("status", "published")
    .gte("ends_at", start); // still running or later
  if (end) q = q.lte("starts_at", end);
  if (groupId) q = q.eq("group_id", groupId);
  if (f.category) q = q.ilike("category", f.category);
  if (f.tag) q = q.contains("tags", [f.tag]);
  if (f.format === "online") q = q.in("location_type", ["online", "hybrid"]);
  if (f.format === "in_person") q = q.in("location_type", ["in_person", "hybrid"]);
  if (f.available) q = q.eq("is_full", false);
  if (f.q) q = q.or(`title.ilike.%${f.q}%,category.ilike.%${f.q}%,description_html.ilike.%${f.q}%`);

  const from = (f.page - 1) * PAGE_SIZE;
  const { data, count } = await q.order("starts_at").range(from, from + PAGE_SIZE - 1);
  return { events: data ?? [], total: count ?? 0 };
}

export async function listPast(orgId: string, page: number) {
  const supabase = await createClient();
  const from = (page - 1) * PAGE_SIZE;
  const { data, count } = await supabase
    .from("events")
    .select(CARD_COLUMNS, { count: "exact" })
    .eq("org_id", orgId)
    .in("status", ["published", "completed"])
    .lt("ends_at", new Date().toISOString())
    .order("starts_at", { ascending: false })
    .range(from, from + PAGE_SIZE - 1);
  return { events: data ?? [], total: count ?? 0 };
}

/** Filter options: the org's groups and the categories in use by upcoming events. */
export async function filterOptions(orgId: string) {
  const supabase = await createClient();
  const [{ data: groups }, { data: cats }] = await Promise.all([
    supabase.from("groups").select("name, slug").eq("org_id", orgId).is("archived_at", null).order("name"),
    supabase.from("events").select("category").eq("org_id", orgId).eq("status", "published").gte("ends_at", new Date().toISOString()).not("category", "is", null),
  ]);
  const categories = [...new Set((cats ?? []).map((c) => c.category!).filter(Boolean))].sort((a, b) => a.localeCompare(b));
  return { groups: groups ?? [], categories };
}

export type CardEvent = Awaited<ReturnType<typeof listUpcoming>>["events"][number];
export { localized } from "./localize";
