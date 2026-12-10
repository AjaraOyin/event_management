import "server-only";
import { randomInt } from "node:crypto";
import { sendEmail } from "@/lib/email";
import { ticketEmail, verificationEmail, type TicketEmailEvent } from "@/lib/email/templates/registration";
import { publicEnv } from "@/lib/env.public";
import { createAdminClient } from "@/lib/supabase/admin";
import { registrationLinks, ticketCodeFor, tokenFor } from "@/lib/tickets.server";
import { sha256, safeEqual } from "@/lib/tokens";

export const CODE_TTL_MINUTES = 15;
export const MAX_CODE_ATTEMPTS = 5;

type Org = { id: string; name: string; primary_color: string; logo_url: string | null };
type Reg = { id: string; name: string; email: string; locale: "en" | "fr"; token_version: number };

export const EVENT_EMAIL_COLUMNS = "id, title, slug, starts_at, ends_at, timezone, location_type, venue, address, online_url";

/** Ticket / waitlist / promotion email. Never throws: email failures are logged in the outbox. */
export async function sendTicketEmail(kind: "confirmed" | "waitlisted" | "promoted", reg: Reg, event: TicketEmailEvent, org: Org) {
  const links = registrationLinks(event.slug, reg);
  try {
    return await sendEmail({
      type: kind === "promoted" ? "waitlist_promoted" : "registration_confirmed",
      orgId: org.id,
      eventId: event.id,
      locale: reg.locale,
      priority: 1,
      message: ticketEmail({
        kind,
        locale: reg.locale,
        to: { email: reg.email, name: reg.name },
        brand: { orgName: org.name, color: org.primary_color, logoUrl: org.logo_url },
        event,
        links: {
          ticket: links.ticket,
          cancel: links.cancel,
          qrImage: `${links.ticket}/qr.png`,
          eventPage: `${publicEnv.NEXT_PUBLIC_SITE_URL}/e/${event.slug}`,
        },
        code: ticketCodeFor(reg),
      }),
    });
  } catch (e) {
    console.error("[registration] ticket email failed:", (e as Error).message);
    return null;
  }
}

const codeHash = (registrationId: string, code: string) => sha256(`${registrationId}:${code}`);

/** Issues a fresh 6-digit code (replacing any previous one) and emails it. */
export async function issueVerification(reg: Reg, event: { id: string; title: string; slug: string }, org: Org) {
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  const db = createAdminClient();
  await db.from("registration_verifications").upsert({
    registration_id: reg.id,
    code_hash: codeHash(reg.id, code),
    expires_at: new Date(Date.now() + CODE_TTL_MINUTES * 60_000).toISOString(),
    attempts: 0,
  });
  try {
    await sendEmail({
      type: "verify_code",
      orgId: org.id,
      eventId: event.id,
      locale: reg.locale,
      priority: 1,
      message: verificationEmail({
        locale: reg.locale,
        to: { email: reg.email, name: reg.name },
        brand: { orgName: org.name, color: org.primary_color, logoUrl: org.logo_url },
        eventTitle: event.title,
        code,
        confirmUrl: `${publicEnv.NEXT_PUBLIC_SITE_URL}/e/${event.slug}/confirm/${tokenFor("confirm", reg)}`,
        minutes: CODE_TTL_MINUTES,
      }),
    });
  } catch (e) {
    console.error("[registration] code email failed:", (e as Error).message);
  }
}

/** Checks a code; counts attempts so it can't be brute-forced. */
export async function checkCode(registrationId: string, code: string): Promise<"ok" | "wrong" | "expired" | "tooMany"> {
  const db = createAdminClient();
  const { data: v } = await db.from("registration_verifications").select("*").eq("registration_id", registrationId).maybeSingle();
  if (!v) return "expired";
  if (v.attempts >= MAX_CODE_ATTEMPTS) return "tooMany";
  if (new Date(v.expires_at) < new Date()) return "expired";
  await db.from("registration_verifications").update({ attempts: v.attempts + 1 }).eq("registration_id", registrationId);
  return safeEqual(codeHash(registrationId, code), v.code_hash) ? "ok" : "wrong";
}

/**
 * Marks a pending registration verified; the DB function decides seat vs
 * waitlist under a lock. Sends the matching email. Returns the final status.
 */
export async function finalizeVerification(registrationId: string) {
  const db = createAdminClient();
  const { data: reg, error } = await db.rpc("confirm_registration", { p_registration_id: registrationId });
  if (error || !reg) throw new Error(`confirm_registration failed: ${error?.message}`);
  await db.from("registration_verifications").delete().eq("registration_id", registrationId);

  const { data: event } = await db
    .from("events")
    .select(`${EVENT_EMAIL_COLUMNS}, org:organizations!inner(id, name, primary_color, logo_url)`)
    .eq("id", reg.event_id)
    .single();
  if (event && (reg.status === "confirmed" || reg.status === "waitlisted")) {
    await sendTicketEmail(reg.status, reg, event, event.org);
  }
  return reg;
}

/** Cancels and, if someone moved off the waitlist, emails them their ticket. */
export async function cancelAndPromote(registrationId: string) {
  const db = createAdminClient();
  const { data: promotedId, error } = await db.rpc("cancel_registration", { p_registration_id: registrationId });
  if (error) throw new Error(`cancel_registration failed: ${error.message}`);
  if (promotedId) {
    const { data: promoted } = await db
      .from("registrations")
      .select(`id, name, email, locale, token_version, event:events!inner(${EVENT_EMAIL_COLUMNS}, org:organizations!inner(id, name, primary_color, logo_url))`)
      .eq("id", promotedId)
      .single();
    if (promoted) await sendTicketEmail("promoted", promoted, promoted.event, promoted.event.org);
  }
  return promotedId as string | null;
}
