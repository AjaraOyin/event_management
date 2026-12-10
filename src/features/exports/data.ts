import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { Tables } from "@/types/database";

/**
 * Rows for the registrations / attendance tables and their exports. One
 * source of truth, so what you see in the table is what you download.
 * Queries run as the signed-in user: RLS only returns rows of events the
 * user manages (callers also check getManagedEvent first).
 */

export type QuestionCol = { id: string; label: string; type: Tables<"event_questions">["type"] };

export type RegistrationRow = {
  id: string;
  name: string;
  email: string;
  status: Tables<"registrations">["status"];
  createdAt: string;
  locale: string;
  isWalkIn: boolean;
  checkedInAt: string | null;
  checkInMethod: string | null;
  answers: Record<string, unknown>;
};

export type AttendanceRow = {
  registrationId: string;
  name: string;
  email: string;
  checkedInAt: string;
  method: string;
  checkedInBy: string | null;
  isWalkIn: boolean;
};

const MAX_ROWS = 10_000;

export async function eventQuestions(eventId: string): Promise<QuestionCol[]> {
  const supabase = await createClient();
  const { data } = await supabase.from("event_questions").select("id, label, type").eq("event_id", eventId).order("position");
  return data ?? [];
}

export async function registrationRows(eventId: string): Promise<RegistrationRow[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("registrations")
    .select("id, name, email, status, created_at, locale, is_walk_in, answers, check_ins(checked_in_at, method)")
    .eq("event_id", eventId)
    .order("created_at")
    .limit(MAX_ROWS);
  return (data ?? []).map((r) => ({
    id: r.id,
    name: r.name,
    email: r.email,
    status: r.status,
    createdAt: r.created_at,
    locale: r.locale,
    isWalkIn: r.is_walk_in,
    checkedInAt: r.check_ins?.checked_in_at ?? null,
    checkInMethod: r.check_ins?.method ?? null,
    answers: (r.answers ?? {}) as Record<string, unknown>,
  }));
}

export async function attendanceRows(eventId: string): Promise<AttendanceRow[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("check_ins")
    .select("registration_id, checked_in_at, method, registration:registrations!inner(name, email, is_walk_in), checker:profiles!check_ins_checked_in_by_fkey(full_name, email)")
    .eq("event_id", eventId)
    .order("checked_in_at")
    .limit(MAX_ROWS);
  return (data ?? []).map((c) => ({
    registrationId: c.registration_id,
    name: c.registration.name,
    email: c.registration.email,
    checkedInAt: c.checked_in_at,
    method: c.method,
    checkedInBy: c.checker ? c.checker.full_name || c.checker.email : null,
    isWalkIn: c.registration.is_walk_in,
  }));
}

/** Human-readable answer for tables and exports. */
export function formatAnswer(value: unknown, yesNo: { yes: string; no: string }): string {
  if (value === undefined || value === null || value === "") return "";
  if (Array.isArray(value)) return value.join("; ");
  if (typeof value === "boolean") return value ? yesNo.yes : yesNo.no;
  return String(value);
}

export type EventSummary = {
  title: string;
  group: string | null;
  startsAt: string;
  endsAt: string;
  timezone: string;
  place: string;
  capacity: number | null;
  confirmed: number;
  waitlisted: number;
  pending: number;
  cancelled: number;
  checkedIn: number;
  walkIns: number;
};

export function summarize(
  e: { title: string; starts_at: string; ends_at: string; timezone: string; capacity: number | null; venue: string | null; address: string | null; location_type: string },
  group: string | null,
  rows: RegistrationRow[],
  onlineLabel: string,
): EventSummary {
  const count = (s: RegistrationRow["status"]) => rows.filter((r) => r.status === s).length;
  return {
    title: e.title,
    group,
    startsAt: e.starts_at,
    endsAt: e.ends_at,
    timezone: e.timezone,
    place: e.location_type === "online" ? onlineLabel : [e.venue, e.address].filter(Boolean).join(", "),
    capacity: e.capacity,
    confirmed: count("confirmed"),
    waitlisted: count("waitlisted"),
    pending: count("pending_verification"),
    cancelled: count("cancelled"),
    checkedIn: rows.filter((r) => r.checkedInAt).length,
    walkIns: rows.filter((r) => r.isWalkIn).length,
  };
}

/** Checked-in share of confirmed registrations (0–1), or null with nobody confirmed. */
export function attendanceRate(s: Pick<EventSummary, "confirmed" | "checkedIn">) {
  return s.confirmed ? s.checkedIn / s.confirmed : null;
}
