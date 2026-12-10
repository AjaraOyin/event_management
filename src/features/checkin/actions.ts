"use server";

import { getLocale } from "next-intl/server";
import { z } from "zod";
import { logAudit } from "@/lib/audit";
import { getCurrentUser } from "@/lib/auth/session";
import { qrSvg } from "@/lib/qr";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { extractTicketToken, normalizeTicketCode, parseToken } from "@/lib/tickets";
import { registrationFromToken, ticketCodeFor } from "@/lib/tickets.server";
import { safeEqual } from "@/lib/tokens";
import { verifyTurnstile } from "@/lib/turnstile";
import { currentWindow, secondsUntilNextWindow, signVenueToken, verifyVenueToken } from "@/lib/venue-token";
import { publicEnv } from "@/lib/env.public";
import { getManagedEvent } from "@/features/events/access";

export type CheckInResult = "ok" | "already_checked_in" | "wrong_event" | "not_confirmed" | "not_active" | "invalid";

export type ScanResponse = {
  result: CheckInResult;
  name?: string;
  email?: string;
  checkedInAt?: string;
  otherEvent?: string;
};

async function performCheckIn(eventId: string, registrationId: string, method: "ticket" | "venue" | "manual", by: string | null) {
  const { data, error } = await createAdminClient().rpc("perform_check_in", {
    p_event_id: eventId,
    p_registration_id: registrationId,
    p_method: method,
    p_by: by as string,
  });
  if (error) throw new Error(`perform_check_in failed: ${error.message}`);
  return data as CheckInResult;
}

async function checkInTime(registrationId: string) {
  const { data } = await createAdminClient().from("check_ins").select("checked_in_at").eq("registration_id", registrationId).maybeSingle();
  return data?.checked_in_at;
}

/** Staff scanner: the QR holds the ticket URL (or the bare token). */
export async function scanTicket(eventId: string, scanned: string): Promise<ScanResponse> {
  const managed = await getManagedEvent(eventId);
  if (!managed) return { result: "invalid" };

  const token = extractTicketToken(String(scanned ?? "").slice(0, 500));
  if (!token) return { result: "invalid" };
  const reg = await registrationFromToken("ticket", token);
  if (!reg) {
    // Signature didn't verify: either forged, or an old ticket of a registration
    // that was since cancelled (cancelling bumps token_version). Only the latter
    // deserves the "not valid any more" message; a forgery is "not a ticket".
    const parsed = parseToken(token);
    if (parsed) {
      const { data: old } = await createAdminClient().from("registrations").select("name, status, event_id").eq("id", parsed.id).maybeSingle();
      if (old && old.event_id === eventId && old.status === "cancelled") return { result: "not_confirmed", name: old.name };
    }
    return { result: "invalid" };
  }
  if (reg.event_id !== eventId) return { result: "wrong_event", name: reg.name, otherEvent: reg.event.title };

  const result = await performCheckIn(eventId, reg.id, "ticket", managed.ctx.user.id);
  return {
    result,
    name: reg.name,
    email: reg.email,
    checkedInAt: result === "ok" || result === "already_checked_in" ? await checkInTime(reg.id) : undefined,
  };
}

/** Manual fallback (dead phone, forgotten ticket): staff search and tap. */
export async function manualCheckIn(eventId: string, registrationId: string): Promise<ScanResponse> {
  const managed = await getManagedEvent(eventId);
  if (!managed || !z.uuid().safeParse(registrationId).success) return { result: "invalid" };
  const { data: reg } = await createAdminClient().from("registrations").select("id, name, email, event_id").eq("id", registrationId).maybeSingle();
  if (!reg || reg.event_id !== eventId) return { result: "wrong_event" };
  const result = await performCheckIn(eventId, registrationId, "manual", managed.ctx.user.id);
  return { result, name: reg.name, email: reg.email, checkedInAt: await checkInTime(registrationId) };
}

/** Undo a check-in made by mistake (audited). */
export async function undoCheckIn(eventId: string, registrationId: string): Promise<{ ok: boolean }> {
  const managed = await getManagedEvent(eventId);
  if (!managed || !z.uuid().safeParse(registrationId).success) return { ok: false };
  const { error, count } = await createAdminClient()
    .from("check_ins")
    .delete({ count: "exact" })
    .eq("event_id", eventId)
    .eq("registration_id", registrationId);
  if (error || !count) return { ok: false };
  await logAudit({ orgId: managed.ctx.org.id, actorId: managed.ctx.user.id, action: "checkin.undo", entityType: "registrations", entityId: registrationId });
  return { ok: true };
}

export type AttendeeRow = { id: string; name: string; email: string; status: string; checkedInAt: string | null };

/** Search registrants by name or email (RLS: only managers of the event see them). */
export async function searchAttendees(eventId: string, query: string): Promise<AttendeeRow[]> {
  const managed = await getManagedEvent(eventId);
  if (!managed) return [];
  const q = String(query ?? "").replace(/[%,()*\\:"']/g, " ").trim().slice(0, 80);
  const supabase = await createClient();
  let req = supabase
    .from("registrations")
    .select("id, name, email, status, check_ins(checked_in_at)")
    .eq("event_id", eventId)
    .in("status", ["confirmed", "waitlisted", "pending_verification"])
    .order("name")
    .limit(30);
  if (q) req = req.or(`name.ilike.%${q}%,email.ilike.%${q}%`);
  const { data } = await req;
  return (data ?? []).map((r) => ({ id: r.id, name: r.name, email: r.email, status: r.status, checkedInAt: r.check_ins?.checked_in_at ?? null }));
}

export type RecentCheckIn = { id: string; name: string; method: string; at: string };

export async function recentCheckIns(eventId: string): Promise<RecentCheckIn[]> {
  const managed = await getManagedEvent(eventId);
  if (!managed) return [];
  const supabase = await createClient();
  const { data } = await supabase
    .from("check_ins")
    .select("registration_id, method, checked_in_at, registration:registrations!inner(name)")
    .eq("event_id", eventId)
    .order("checked_in_at", { ascending: false })
    .limit(8);
  return (data ?? []).map((c) => ({ id: c.registration_id, name: c.registration.name, method: c.method, at: c.checked_in_at }));
}

async function venueSecret(eventId: string) {
  const { data } = await createAdminClient().from("venue_qr_secrets").select("secret").eq("event_id", eventId).single();
  if (!data) throw new Error("venue secret missing");
  // bytea arrives hex-encoded ("\\x…")
  return Buffer.from(String(data.secret).replace(/^\\x/, ""), "hex");
}

function checkinWindowState(e: { starts_at: string; ends_at: string; checkin_opens_minutes: number; status: string }, now = Date.now()) {
  const opens = new Date(e.starts_at).getTime() - e.checkin_opens_minutes * 60_000;
  if (e.status === "completed") return { state: "ended" as const, opensAt: new Date(opens).toISOString() };
  if (e.status !== "published") return { state: "inactive" as const, opensAt: new Date(opens).toISOString() };
  if (now < opens) return { state: "notYet" as const, opensAt: new Date(opens).toISOString() };
  if (now > new Date(e.ends_at).getTime()) return { state: "ended" as const, opensAt: new Date(opens).toISOString() };
  return { state: "open" as const, opensAt: new Date(opens).toISOString() };
}

/** Projector: the current rotating QR (only during the check-in window). */
export async function getVenueQr(eventId: string) {
  const managed = await getManagedEvent(eventId);
  if (!managed) return null;
  const e = managed.event;
  if (e.checkin_method === "ticket") return { state: "disabled" as const };
  const w = checkinWindowState(e);
  if (w.state !== "open") return { state: w.state, opensAt: w.opensAt, checkedIn: e.checked_in_count, confirmed: e.confirmed_count };

  const token = signVenueToken(await venueSecret(eventId), eventId, currentWindow());
  const url = `${publicEnv.NEXT_PUBLIC_SITE_URL}/e/${e.slug}/checkin?t=${encodeURIComponent(token)}`;
  return {
    state: "open" as const,
    svg: await qrSvg(url),
    url,
    refreshIn: secondsUntilNextWindow(),
    checkedIn: e.checked_in_count,
    confirmed: e.confirmed_count,
  };
}

export type VenueResult =
  | { ok: true; name: string; already: boolean }
  | { ok: false; error: "expired" | "invalid" | "notFound" | "wrongCode" | "not_confirmed" | "not_active" | "rateLimited" | "walkInsClosed" | "full" | "captcha" | "signInRequired" | "generic" };

async function loadVenueEvent(slug: string) {
  const { data } = await createAdminClient()
    .from("events")
    .select("id, slug, title, status, starts_at, ends_at, checkin_opens_minutes, checkin_method, allow_walk_ins, registration_mode, org:organizations!inner(allowed_email_domains)")
    .eq("slug", slug)
    .maybeSingle();
  return data;
}

async function checkVenueToken(event: { id: string; checkin_method: string }, token: string) {
  if (event.checkin_method === "ticket") return "invalid" as const;
  return verifyVenueToken(await venueSecret(event.id), event.id, token);
}

/** Self check-in after scanning the venue QR: signed-in account, or email + ticket code. */
export async function venueCheckIn(input: { slug: string; venueToken: string; email?: string; code?: string }): Promise<VenueResult> {
  const ip = await clientIp();
  if (!(await rateLimit(`venue:ip:${ip}`, 20, 600))) return { ok: false, error: "rateLimited" };
  const event = await loadVenueEvent(String(input.slug ?? ""));
  if (!event) return { ok: false, error: "invalid" };
  const tokenState = await checkVenueToken(event, String(input.venueToken ?? ""));
  if (tokenState !== "ok") return { ok: false, error: tokenState };

  const db = createAdminClient();
  const user = await getCurrentUser();
  let reg: { id: string; name: string; token_version: number } | null = null;

  if (input.email || input.code) {
    const email = z.email().safeParse(String(input.email ?? "").trim().toLowerCase());
    if (!email.success) return { ok: false, error: "notFound" };
    if (!(await rateLimit(`venue:email:${email.data}`, 8, 600))) return { ok: false, error: "rateLimited" };
    const { data } = await db.from("registrations").select("id, name, token_version").eq("event_id", event.id).eq("email", email.data).neq("status", "cancelled").maybeSingle();
    if (!data) return { ok: false, error: "notFound" };
    if (!safeEqual(ticketCodeFor(data), normalizeTicketCode(String(input.code ?? "")))) return { ok: false, error: "wrongCode" };
    reg = data;
  } else if (user) {
    const { data } = await db
      .from("registrations")
      .select("id, name, token_version")
      .eq("event_id", event.id)
      .or(`user_id.eq.${user.id},email.eq."${user.email.replace(/"/g, "")}"`)
      .neq("status", "cancelled")
      .maybeSingle();
    if (!data) return { ok: false, error: "notFound" };
    reg = data;
  } else {
    return { ok: false, error: "notFound" };
  }

  const result = await performCheckIn(event.id, reg.id, "venue", null);
  if (result === "ok" || result === "already_checked_in") return { ok: true, name: reg.name, already: result === "already_checked_in" };
  return { ok: false, error: result === "not_confirmed" ? "not_confirmed" : result === "not_active" ? "not_active" : "generic" };
}

/** Walk-in: register and check in at the door in one step (when the event allows it). */
export async function walkInCheckIn(input: { slug: string; venueToken: string; name: string; email: string; turnstileToken?: string | null }): Promise<VenueResult> {
  const ip = await clientIp();
  if (!(await rateLimit(`walkin:ip:${ip}`, 10, 600))) return { ok: false, error: "rateLimited" };
  const event = await loadVenueEvent(String(input.slug ?? ""));
  if (!event) return { ok: false, error: "invalid" };
  if (!event.allow_walk_ins) return { ok: false, error: "walkInsClosed" };
  const tokenState = await checkVenueToken(event, String(input.venueToken ?? ""));
  if (tokenState !== "ok") return { ok: false, error: tokenState };

  const user = await getCurrentUser();
  if (event.registration_mode === "members_only" && !user) return { ok: false, error: "signInRequired" };
  if (!user && !(await verifyTurnstile(input.turnstileToken, ip))) return { ok: false, error: "captcha" };

  const parsed = z.object({ name: z.string().trim().min(1).max(160), email: z.email().max(254) }).safeParse({
    name: input.name,
    email: (user?.email ?? input.email ?? "").trim().toLowerCase(),
  });
  if (!parsed.success) return { ok: false, error: "invalid" };

  const db = createAdminClient();
  const { data: existing } = await db.from("registrations").select("id, name").eq("event_id", event.id).eq("email", parsed.data.email).neq("status", "cancelled").maybeSingle();
  let regId = existing?.id;
  let name = existing?.name ?? parsed.data.name;
  if (!regId) {
    const locale = (await getLocale()) === "fr" ? "fr" : "en";
    const { data: reg, error } = await db.rpc("create_registration", {
      p_event_id: event.id,
      p_user_id: (user?.id ?? null) as string,
      p_name: parsed.data.name,
      p_email: parsed.data.email,
      p_answers: {},
      p_locale: locale,
      p_needs_verification: false,
      p_walk_in: true,
    });
    if (error || !reg) return { ok: false, error: error?.message.includes("event_full") ? "full" : "generic" };
    regId = reg.id;
    name = reg.name;
  }
  const result = await performCheckIn(event.id, regId, "venue", null);
  if (result === "ok" || result === "already_checked_in") return { ok: true, name, already: result === "already_checked_in" };
  return { ok: false, error: result === "not_confirmed" ? "not_confirmed" : result === "not_active" ? "not_active" : "generic" };
}
