"use server";

import { revalidatePath } from "next/cache";
import { randomBytes } from "node:crypto";
import { z } from "zod";
import { fail, fromPgError, ok, type ActionResult } from "@/lib/action-result";
import { logAudit } from "@/lib/audit";
import { wallTimeToUtc, wallTimeToUtcOrNull } from "@/lib/datetime";
import { getOrgContext, type OrgContext } from "@/lib/org/context";
import { sanitizeDescription } from "@/lib/sanitize";
import { slugify } from "@/lib/slug";
import { createClient } from "@/lib/supabase/server";
import type { TablesInsert } from "@/types/database";
import { canDelete, eventGroupsFor, getManagedEvent } from "./access";
import { notifyRegistrants } from "./notify";
import { eventFormSchema, type EventFormParsed, type EventFormValues } from "./schema";

const fieldErrors = (issues: z.core.$ZodIssue[]) =>
  Object.fromEntries(issues.map((i) => [i.path.join("."), i.message]));

function randomSuffix() {
  return randomBytes(3).toString("base64url").toLowerCase().replace(/[^a-z0-9]/g, "x").slice(0, 4);
}

export async function uniqueEventSlug(title: string) {
  return `${slugify(title, 50) || "event"}-${randomSuffix()}`;
}

/** Maps validated form values to event columns (shared by create and update). */
function toColumns(v: EventFormParsed, orgId: string) {
  const other = v.content_locale === "en" ? "fr" : "en";
  const translation = v.translation_title
    ? { [other]: { title: v.translation_title, description_html: sanitizeDescription(v.translation_description_html ?? "") } }
    : {};
  // only accept cover images from this org's folder
  const cover = v.cover_path && v.cover_path.startsWith(`${orgId}/`) && !v.cover_path.includes("..") ? v.cover_path : null;

  return {
    group_id: v.group_id,
    title: v.title,
    description_html: sanitizeDescription(v.description_html),
    content_locale: v.content_locale,
    translations: translation,
    category: v.category || null,
    tags: [...new Set(v.tags.map((t) => t.toLowerCase()))],
    starts_at: wallTimeToUtc(v.starts_at_local, v.timezone),
    ends_at: wallTimeToUtc(v.ends_at_local, v.timezone),
    timezone: v.timezone,
    location_type: v.location_type,
    venue: v.location_type === "online" ? null : v.venue || null,
    address: v.location_type === "online" ? null : v.address || null,
    online_url: v.location_type === "in_person" ? null : v.online_url || null,
    cover_path: cover,
    capacity: v.capacity,
    waitlist_enabled: v.waitlist_enabled,
    registration_mode: v.registration_mode,
    registration_opens_at: wallTimeToUtcOrNull(v.registration_opens_local, v.timezone),
    registration_deadline: wallTimeToUtcOrNull(v.registration_deadline_local, v.timezone),
    checkin_method: v.checkin_method,
    checkin_opens_minutes: v.checkin_opens_minutes,
    allow_walk_ins: v.allow_walk_ins,
    contact_name: v.contact_name || null,
    contact_email: v.contact_email || null,
  };
}

/** Keeps question ids stable (answers are keyed by them); deletes removed ones. */
async function syncQuestions(eventId: string, questions: EventFormParsed["questions"]) {
  const supabase = await createClient();
  const { data: existing } = await supabase.from("event_questions").select("id").eq("event_id", eventId);
  const keep = new Set(questions.map((q) => q.id).filter(Boolean));
  const toDelete = (existing ?? []).map((q) => q.id).filter((id) => !keep.has(id));
  if (toDelete.length) {
    const { error } = await supabase.from("event_questions").delete().in("id", toDelete);
    if (error) return error;
  }
  const rows = questions.map((q, position) => ({
    ...(q.id && (existing ?? []).some((e) => e.id === q.id) ? { id: q.id } : {}),
    event_id: eventId,
    label: q.label,
    help_text: q.help_text || null,
    type: q.type,
    options: ["single_choice", "multiple_choice"].includes(q.type) ? q.options : [],
    required: q.required,
    position,
  }));
  const updates = rows.filter((r) => "id" in r);
  const inserts = rows.filter((r) => !("id" in r));
  if (updates.length) {
    const { error } = await supabase.from("event_questions").upsert(updates);
    if (error) return error;
  }
  if (inserts.length) {
    const { error } = await supabase.from("event_questions").insert(inserts);
    if (error) return error;
  }
  return null;
}

async function assertGroupAllowed(ctx: OrgContext, groupId: string) {
  const groups = await eventGroupsFor(ctx);
  return groups.some((g) => g.id === groupId);
}

export async function createEvent(input: EventFormValues, publish = false): Promise<ActionResult<{ id: string }>> {
  const ctx = await getOrgContext();
  if (!ctx) return fail("forbidden");
  const parsed = eventFormSchema.safeParse(input);
  if (!parsed.success) return fail("invalid", { fields: fieldErrors(parsed.error.issues) });
  if (!(await assertGroupAllowed(ctx, parsed.data.group_id))) return fail("forbidden");

  const supabase = await createClient();
  const row: TablesInsert<"events"> = {
    ...toColumns(parsed.data, ctx.org.id),
    org_id: ctx.org.id,
    slug: await uniqueEventSlug(parsed.data.title),
    owner_id: ctx.user.id,
    created_by: ctx.user.id,
    updated_by: ctx.user.id,
    // the DB trigger turns "published" into "pending_approval" when the org requires it
    status: publish ? "published" : "draft",
  };
  const { data, error } = await supabase.from("events").insert(row).select("id").single();
  if (error) return fail(fromPgError(error));

  const qErr = await syncQuestions(data.id, parsed.data.questions);
  if (qErr) return fail(fromPgError(qErr));

  revalidatePath("/dashboard/events");
  return ok({ id: data.id });
}

export async function updateEvent(eventId: string, input: EventFormValues): Promise<ActionResult> {
  const managed = await getManagedEvent(eventId);
  if (!managed) return fail("forbidden");
  const { ctx, event } = managed;
  const parsed = eventFormSchema.safeParse(input);
  if (!parsed.success) return fail("invalid", { fields: fieldErrors(parsed.error.issues) });
  // moving to another group requires being allowed there (also enforced by a DB trigger)
  if (parsed.data.group_id !== event.group_id && !(await assertGroupAllowed(ctx, parsed.data.group_id))) return fail("forbidden");

  const cols = toColumns(parsed.data, ctx.org.id);
  const supabase = await createClient();
  const { error } = await supabase.from("events").update({ ...cols, updated_by: ctx.user.id }).eq("id", eventId);
  if (error) return fail(fromPgError(error));

  const qErr = await syncQuestions(eventId, parsed.data.questions);
  if (qErr) return fail(fromPgError(qErr));

  // Tell registrants when what matters to them changed
  const moved =
    cols.starts_at !== event.starts_at || cols.ends_at !== event.ends_at || cols.venue !== event.venue ||
    cols.address !== event.address || cols.online_url !== event.online_url || cols.location_type !== event.location_type;
  if (moved && event.status === "published" && event.confirmed_count + event.waitlist_count > 0) {
    notifyRegistrants(eventId, "updated");
  }

  revalidatePath(`/dashboard/events/${eventId}`);
  revalidatePath(`/e/${event.slug}`);
  return ok(undefined);
}

/** Publish, or submit for approval when the org requires it (and the user isn't admin). */
export async function publishEvent(eventId: string): Promise<ActionResult<{ status: string }>> {
  const managed = await getManagedEvent(eventId);
  if (!managed) return fail("forbidden");
  const { ctx, event } = managed;
  if (!["draft", "pending_approval"].includes(event.status)) return fail("invalid");
  if (new Date(event.ends_at) < new Date()) return fail("invalid");

  const needsApproval = ctx.org.require_event_approval && ctx.role !== "admin";
  const status = needsApproval ? "pending_approval" : "published";
  const supabase = await createClient();
  const { error } = await supabase.from("events").update({ status, updated_by: ctx.user.id }).eq("id", eventId);
  if (error) return fail(fromPgError(error));

  revalidatePath(`/dashboard/events/${eventId}`);
  revalidatePath("/dashboard/events");
  return ok({ status });
}

/** Back to draft (only before anyone registered). */
export async function unpublishEvent(eventId: string): Promise<ActionResult> {
  const managed = await getManagedEvent(eventId);
  if (!managed) return fail("forbidden");
  const { ctx, event } = managed;
  if (event.status !== "published" && event.status !== "pending_approval") return fail("invalid");
  if (event.confirmed_count + event.waitlist_count > 0) return fail("hasRegistrations");

  const supabase = await createClient();
  const { error } = await supabase.from("events").update({ status: "draft", updated_by: ctx.user.id }).eq("id", eventId);
  if (error) return fail(fromPgError(error));
  revalidatePath(`/dashboard/events/${eventId}`);
  return ok(undefined);
}

export async function cancelEvent(eventId: string, reason: string): Promise<ActionResult> {
  const managed = await getManagedEvent(eventId);
  if (!managed || !canDelete(managed.ctx, managed.event)) return fail("forbidden");
  const { ctx, event } = managed;
  if (event.status === "cancelled") return fail("invalid");
  const cleanReason = z.string().trim().max(500).safeParse(reason);
  if (!cleanReason.success) return fail("invalid");

  const supabase = await createClient();
  const { error } = await supabase
    .from("events")
    .update({ status: "cancelled", cancel_reason: cleanReason.data || null, updated_by: ctx.user.id })
    .eq("id", eventId);
  if (error) return fail(fromPgError(error));

  if (event.status === "published") notifyRegistrants(eventId, "cancelled", cleanReason.data || null);
  revalidatePath(`/dashboard/events/${eventId}`);
  revalidatePath(`/e/${event.slug}`);
  return ok(undefined);
}

/** Copies everything except dates (moved one week later) and registrations; lands as a draft. */
export async function duplicateEvent(eventId: string): Promise<ActionResult<{ id: string }>> {
  const managed = await getManagedEvent(eventId);
  if (!managed) return fail("forbidden");
  const { ctx, event } = managed;
  if (!(await assertGroupAllowed(ctx, event.group_id))) return fail("forbidden");

  const week = 7 * 86_400_000;
  const shift = (iso: string | null) => (iso ? new Date(new Date(iso).getTime() + week).toISOString() : null);
  const supabase = await createClient();
  const { data: copy, error } = await supabase
    .from("events")
    .insert({
      org_id: ctx.org.id,
      group_id: event.group_id,
      owner_id: ctx.user.id,
      created_by: ctx.user.id,
      updated_by: ctx.user.id,
      title: event.title,
      slug: await uniqueEventSlug(event.title),
      description_html: event.description_html,
      content_locale: event.content_locale,
      translations: event.translations,
      category: event.category,
      tags: event.tags,
      starts_at: shift(event.starts_at)!,
      ends_at: shift(event.ends_at)!,
      timezone: event.timezone,
      location_type: event.location_type,
      venue: event.venue,
      address: event.address,
      online_url: event.online_url,
      cover_path: event.cover_path,
      capacity: event.capacity,
      waitlist_enabled: event.waitlist_enabled,
      registration_mode: event.registration_mode,
      registration_opens_at: null,
      registration_deadline: null,
      checkin_method: event.checkin_method,
      checkin_opens_minutes: event.checkin_opens_minutes,
      allow_walk_ins: event.allow_walk_ins,
      contact_name: event.contact_name,
      contact_email: event.contact_email,
      status: "draft",
    })
    .select("id")
    .single();
  if (error) return fail(fromPgError(error));

  const { data: questions } = await supabase.from("event_questions").select("label, help_text, type, options, required, position").eq("event_id", eventId);
  if (questions?.length) await supabase.from("event_questions").insert(questions.map((q) => ({ ...q, event_id: copy.id })));

  revalidatePath("/dashboard/events");
  return ok({ id: copy.id });
}

/** Only events nobody registered for can be deleted; otherwise cancel (keeps history). */
export async function deleteEvent(eventId: string): Promise<ActionResult> {
  const managed = await getManagedEvent(eventId);
  if (!managed || !canDelete(managed.ctx, managed.event)) return fail("forbidden");
  const { ctx, event } = managed;

  const supabase = await createClient();
  const { count } = await supabase.from("registrations").select("id", { count: "exact", head: true }).eq("event_id", eventId);
  if ((count ?? 0) > 0) return fail("hasRegistrations");

  const { error } = await supabase.from("events").delete().eq("id", eventId);
  if (error) return fail(fromPgError(error));
  await logAudit({ orgId: ctx.org.id, actorId: ctx.user.id, action: "event.delete_requested", entityType: "events", entityId: eventId, metadata: { title: event.title } });
  revalidatePath("/dashboard/events");
  return ok(undefined);
}

/** Admin only: give another staff member co-moderator rights on one event. */
export async function addComoderator(eventId: string, userId: string): Promise<ActionResult> {
  const managed = await getManagedEvent(eventId);
  if (!managed || managed.ctx.role !== "admin") return fail("forbidden");
  if (!z.uuid().safeParse(userId).success || userId === managed.event.owner_id) return fail("invalid");

  const supabase = await createClient();
  const { data: member } = await supabase.from("memberships").select("user_id").eq("org_id", managed.ctx.org.id).eq("user_id", userId).maybeSingle();
  if (!member) return fail("invalid");
  const { error } = await supabase.from("event_comoderators").insert({ event_id: eventId, user_id: userId, added_by: managed.ctx.user.id });
  if (error && error.code !== "23505") return fail(fromPgError(error));

  await logAudit({ orgId: managed.ctx.org.id, actorId: managed.ctx.user.id, action: "event.comoderator_add", entityType: "events", entityId: eventId, metadata: { user: userId } });
  revalidatePath(`/dashboard/events/${eventId}`);
  return ok(undefined);
}

export async function removeComoderator(eventId: string, userId: string): Promise<ActionResult> {
  const managed = await getManagedEvent(eventId);
  if (!managed || managed.ctx.role !== "admin") return fail("forbidden");
  if (!z.uuid().safeParse(userId).success) return fail("invalid");

  const supabase = await createClient();
  const { error } = await supabase.from("event_comoderators").delete().eq("event_id", eventId).eq("user_id", userId);
  if (error) return fail(fromPgError(error));
  await logAudit({ orgId: managed.ctx.org.id, actorId: managed.ctx.user.id, action: "event.comoderator_remove", entityType: "events", entityId: eventId, metadata: { user: userId } });
  revalidatePath(`/dashboard/events/${eventId}`);
  return ok(undefined);
}
