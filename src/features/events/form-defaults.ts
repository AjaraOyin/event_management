import { utcToWallTime, utcToWallTimeOrEmpty } from "@/lib/datetime";
import type { ActiveOrg } from "@/lib/org/context";
import type { Tables } from "@/types/database";
import type { EventFormValues } from "./schema";

/** A new event: next week, 18:00–20:00 in the org's timezone, org defaults. */
export function newEventDefaults(org: ActiveOrg, groupId: string | undefined, locale: "en" | "fr"): EventFormValues {
  const start = new Date(Date.now() + 7 * 86_400_000);
  const day = utcToWallTime(start.toISOString(), org.timezone).slice(0, 10);
  return {
    title: "",
    group_id: groupId ?? "",
    description_html: "",
    content_locale: locale,
    translation_title: "",
    translation_description_html: "",
    category: "",
    tags: [],
    starts_at_local: `${day}T18:00`,
    ends_at_local: `${day}T20:00`,
    timezone: org.timezone,
    location_type: "in_person",
    venue: "",
    address: "",
    online_url: "",
    cover_path: null,
    capacity: null,
    waitlist_enabled: true,
    registration_mode: org.default_registration_mode,
    registration_opens_local: "",
    registration_deadline_local: "",
    checkin_method: "ticket",
    checkin_opens_minutes: 30,
    allow_walk_ins: false,
    contact_name: "",
    contact_email: "",
    questions: [],
  };
}

export function eventToFormValues(
  e: Tables<"events">,
  questions: Pick<Tables<"event_questions">, "id" | "label" | "help_text" | "type" | "options" | "required">[],
): EventFormValues {
  const other = e.content_locale === "en" ? "fr" : "en";
  const tr = ((e.translations ?? {}) as Record<string, { title?: string; description_html?: string }>)[other] ?? {};
  return {
    title: e.title,
    group_id: e.group_id,
    description_html: e.description_html,
    content_locale: e.content_locale,
    translation_title: tr.title ?? "",
    translation_description_html: tr.description_html ?? "",
    category: e.category ?? "",
    tags: e.tags,
    starts_at_local: utcToWallTime(e.starts_at, e.timezone),
    ends_at_local: utcToWallTime(e.ends_at, e.timezone),
    timezone: e.timezone,
    location_type: e.location_type,
    venue: e.venue ?? "",
    address: e.address ?? "",
    online_url: e.online_url ?? "",
    cover_path: e.cover_path,
    capacity: e.capacity,
    waitlist_enabled: e.waitlist_enabled,
    registration_mode: e.registration_mode,
    registration_opens_local: utcToWallTimeOrEmpty(e.registration_opens_at, e.timezone),
    registration_deadline_local: utcToWallTimeOrEmpty(e.registration_deadline, e.timezone),
    checkin_method: e.checkin_method,
    checkin_opens_minutes: e.checkin_opens_minutes,
    allow_walk_ins: e.allow_walk_ins,
    contact_name: e.contact_name ?? "",
    contact_email: e.contact_email ?? "",
    questions: questions.map((q) => ({
      id: q.id,
      label: q.label,
      help_text: q.help_text ?? "",
      type: q.type,
      options: Array.isArray(q.options) ? (q.options as string[]) : [],
      required: q.required,
    })),
  };
}
