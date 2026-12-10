/** Turns raw audit rows into something a person can read. Pure, so it's unit-tested. */

export const AUDIT_CATEGORIES = {
  events: ["events.", "event.", "flyer."],
  registrations: ["registration.", "checkin."],
  exports: ["export."],
  team: ["memberships.", "invite.", "moderator."],
  groups: ["groups."],
  settings: ["organizations."],
} as const;
export type AuditCategory = keyof typeof AUDIT_CATEGORIES;

export function isAuditCategory(v: unknown): v is AuditCategory {
  return typeof v === "string" && Object.hasOwn(AUDIT_CATEGORIES, v);
}

/** PostgREST `or` filter for a category, e.g. "action.like.events.*,action.like.event.*". */
export function categoryFilter(category: AuditCategory) {
  return AUDIT_CATEGORIES[category].map((p) => `action.like.${p}*`).join(",");
}

/** Message key for an action ("events.update" → "events_update"); next-intl treats dots as nesting. */
export const actionKey = (action: string) => action.replace(/\./g, "_");

type Meta = {
  row?: Record<string, unknown>;
  changed?: Record<string, { from: unknown; to: unknown }>;
  title?: string;
  email?: string;
  [k: string]: unknown;
};

export type AuditEntry = { action: string; entity_type: string; entity_id: string | null; metadata: unknown };
export type Lookups = { events: Map<string, string>; groups: Map<string, string>; people: Map<string, string> };

const HIDDEN_FIELDS = new Set(["id", "org_id", "created_at", "updated_at", "translations", "description_html", "slug", "confirmed_count", "waitlist_count", "checked_in_count", "is_full"]);

function show(v: unknown): string {
  if (v === null || v === undefined || v === "") return "—";
  if (Array.isArray(v)) return v.length ? v.join(", ") : "—";
  if (typeof v === "object") return JSON.stringify(v);
  return String(v);
}

export function describeAudit(e: AuditEntry, lookups: Lookups) {
  const meta = (e.metadata ?? {}) as Meta;
  const row = meta.row ?? {};
  let target: string | null = null;
  let href: string | null = null;

  if (e.entity_type === "events" || e.entity_type === "event") {
    target = (e.entity_id && lookups.events.get(e.entity_id)) || (row.title as string) || meta.title || meta.changed?.title?.to as string || null;
    if (e.entity_id && lookups.events.has(e.entity_id)) href = `/dashboard/events/${e.entity_id}`;
  } else if (e.entity_type === "groups") {
    target = (e.entity_id && lookups.groups.get(e.entity_id)) || (row.name as string) || null;
  } else if (e.entity_type === "memberships") {
    const userId = row.user_id as string | undefined;
    target = (userId && lookups.people.get(userId)) || null;
    if (row.role) target = target ? `${target} (${row.role})` : String(row.role);
  } else if (e.entity_type === "registrations") {
    target = meta.email ?? null;
  } else if (e.entity_type === "invites" || e.action.startsWith("invite.")) {
    target = meta.email ?? (Array.isArray(meta.emails) ? `${meta.emails.length}` : null);
  }

  const changes = Object.entries(meta.changed ?? {})
    .filter(([k]) => !HIDDEN_FIELDS.has(k))
    .map(([field, c]) => ({ field, from: show(c.from), to: show(c.to) }));

  // Small, flat extras worth showing (format, rows, template…)
  const extras = Object.entries(meta)
    .filter(([k, v]) => !["row", "changed", "title", "email", "user"].includes(k) && v !== null && typeof v !== "object")
    .map(([k, v]) => `${k}: ${show(v)}`);

  return { target, href, changes, extras };
}

/** Ids to resolve for a page of entries (events, groups, people). */
export function lookupIds(entries: (AuditEntry & { actor_id: string | null })[]) {
  const events = new Set<string>(), groups = new Set<string>(), people = new Set<string>();
  for (const e of entries) {
    if (e.actor_id) people.add(e.actor_id);
    const row = ((e.metadata ?? {}) as Meta).row ?? {};
    if (e.entity_id && (e.entity_type === "events" || e.entity_type === "event")) events.add(e.entity_id);
    if (e.entity_id && e.entity_type === "groups") groups.add(e.entity_id);
    if (e.entity_type === "memberships" && typeof row.user_id === "string") people.add(row.user_id);
  }
  return { events: [...events], groups: [...groups], people: [...people] };
}
