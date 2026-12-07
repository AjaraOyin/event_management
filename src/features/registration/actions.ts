"use server";

import { redirect } from "next/navigation";
import { getLocale } from "next-intl/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth/session";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { createAdminClient } from "@/lib/supabase/admin";
import { registrationFromToken, registrationLinks } from "@/lib/tickets.server";
import { verifyTurnstile } from "@/lib/turnstile";
import { registrationWindow } from "@/features/public/event";
import { answersSchema, compactAnswers, emailDomainAllowed, type Question } from "./answers";
import { cancelAndPromote, checkCode, EVENT_EMAIL_COLUMNS, finalizeVerification, issueVerification, sendTicketEmail } from "./service";

export type RegisterError =
  | "invalid" | "rateLimited" | "captcha" | "signInRequired" | "domainNotAllowed" | "closed" | "full"
  | "notOpenYet" | "generic";

export type RegisterResult =
  | { ok: true; status: "confirmed" | "waitlisted"; ticketUrl: string }
  | { ok: true; status: "pending_verification"; registrationId: string; email: string }
  | { ok: true; status: "already"; email: string }
  | { ok: false; error: RegisterError; fields?: Record<string, string> };

const registerSchema = z.object({
  eventId: z.uuid(),
  name: z.string().trim().min(1).max(160),
  email: z.email().max(254).transform((e) => e.trim().toLowerCase()),
  answers: z.record(z.string(), z.unknown()).default({}),
  turnstileToken: z.string().max(4096).nullable().optional(),
});

const ticketPath = (url: string) => new URL(url).pathname;

/**
 * Registers someone for an event. Handles the three modes:
 *   members_only    sign-in required (+ optional email-domain restriction)
 *   email_verified  no account; a 6-digit code confirms the email first
 *   open            no account, no verification (CAPTCHA + rate limits)
 * A signed-in user always registers with their verified account email, so
 * they skip the CAPTCHA and the code in every mode.
 */
export async function registerForEvent(input: z.input<typeof registerSchema>): Promise<RegisterResult> {
  const parsed = registerSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "invalid", fields: Object.fromEntries(parsed.error.issues.map((i) => [String(i.path[0]), i.code])) };
  const { eventId, turnstileToken } = parsed.data;

  const ip = await clientIp();
  if (!(await rateLimit(`register:ip:${ip}`, 10, 600))) return { ok: false, error: "rateLimited" };

  const db = createAdminClient();
  const { data: event } = await db
    .from("events")
    .select(`${EVENT_EMAIL_COLUMNS}, status, registration_mode, registration_opens_at, registration_deadline, is_full, waitlist_enabled, org:organizations!inner(id, name, primary_color, logo_url, allowed_email_domains, is_public)`)
    .eq("id", eventId)
    .maybeSingle();
  if (!event || !event.org.is_public) return { ok: false, error: "closed" };

  const window = registrationWindow(event);
  if (window === "notYetOpen") return { ok: false, error: "notOpenYet" };
  if (window !== "open") return { ok: false, error: "closed" };
  if (event.is_full && !event.waitlist_enabled) return { ok: false, error: "full" };

  // Who is registering?
  const user = await getCurrentUser();
  let email = parsed.data.email;
  if (user) {
    email = user.email.toLowerCase(); // never trust a typed email when we know the account
  } else if (event.registration_mode === "members_only") {
    return { ok: false, error: "signInRequired" };
  } else if (!(await verifyTurnstile(turnstileToken, ip))) {
    return { ok: false, error: "captcha" };
  }
  if (event.registration_mode === "members_only" && !emailDomainAllowed(email, event.org.allowed_email_domains)) {
    return { ok: false, error: "domainNotAllowed" };
  }
  if (!(await rateLimit(`register:email:${email}`, 6, 3600))) return { ok: false, error: "rateLimited" };

  // Custom questions
  const { data: questions } = await db.from("event_questions").select("id, label, type, options, required").eq("event_id", eventId);
  const answers = answersSchema((questions ?? []) as Question[]).safeParse(parsed.data.answers);
  if (!answers.success) {
    return { ok: false, error: "invalid", fields: Object.fromEntries(answers.error.issues.map((i) => [`answers.${String(i.path[0])}`, i.code])) };
  }

  const locale = ((await getLocale()) === "fr" ? "fr" : "en") as "en" | "fr";
  const needsVerification = event.registration_mode === "email_verified" && !user;

  // Already registered with this email?
  const { data: existing } = await db
    .from("registrations")
    .select("id, name, email, locale, status, token_version")
    .eq("event_id", eventId)
    .eq("email", email)
    .neq("status", "cancelled")
    .maybeSingle();
  if (existing) {
    if (existing.status === "pending_verification") {
      await issueVerification(existing, event, event.org);
      return { ok: true, status: "pending_verification", registrationId: existing.id, email };
    }
    // Re-send the ticket to the registered address only (no information leak)
    await sendTicketEmail(existing.status === "waitlisted" ? "waitlisted" : "confirmed", existing, event, event.org);
    return { ok: true, status: "already", email };
  }

  const { data: reg, error } = await db.rpc("create_registration", {
    p_event_id: eventId,
    p_user_id: (user?.id ?? null) as string,
    p_name: parsed.data.name,
    p_email: email,
    p_answers: compactAnswers(answers.data as Record<string, unknown>) as never,
    p_locale: locale,
    p_needs_verification: needsVerification,
  });
  if (error || !reg) {
    if (error?.code === "23505") return { ok: true, status: "already", email };
    const msg = error?.message ?? "";
    if (msg.includes("event_full")) return { ok: false, error: "full" };
    if (msg.includes("registration_not_open")) return { ok: false, error: "notOpenYet" };
    if (msg.includes("registration_closed") || msg.includes("event_not_open")) return { ok: false, error: "closed" };
    console.error("[register] create_registration failed:", msg);
    return { ok: false, error: "generic" };
  }

  if (reg.status === "pending_verification") {
    await issueVerification(reg, event, event.org);
    return { ok: true, status: "pending_verification", registrationId: reg.id, email };
  }
  const status = reg.status === "waitlisted" ? "waitlisted" : "confirmed";
  await sendTicketEmail(status, reg, event, event.org);
  return { ok: true, status, ticketUrl: ticketPath(registrationLinks(event.slug, reg).ticket) };
}

export type VerifyResult =
  | { ok: true; ticketUrl: string; status: "confirmed" | "waitlisted" | "cancelled" }
  | { ok: false; error: "wrong" | "expired" | "tooMany" | "rateLimited" | "invalid" };

/** Step 2 of "open with email verification": the 6-digit code. */
export async function verifyRegistrationCode(registrationId: string, code: string): Promise<VerifyResult> {
  const parsed = z.object({ id: z.uuid(), code: z.string().regex(/^\d{6}$/) }).safeParse({ id: registrationId, code: code.trim() });
  if (!parsed.success) return { ok: false, error: "invalid" };
  const ip = await clientIp();
  if (!(await rateLimit(`verify:ip:${ip}`, 30, 600))) return { ok: false, error: "rateLimited" };

  const check = await checkCode(parsed.data.id, parsed.data.code);
  if (check !== "ok") return { ok: false, error: check };

  const reg = await finalizeVerification(parsed.data.id);
  const { data: event } = await createAdminClient().from("events").select("slug").eq("id", reg.event_id).single();
  return {
    ok: true,
    status: reg.status === "confirmed" ? "confirmed" : reg.status === "waitlisted" ? "waitlisted" : "cancelled",
    ticketUrl: ticketPath(registrationLinks(event!.slug, reg).ticket),
  };
}

export async function resendVerificationCode(registrationId: string): Promise<{ ok: boolean; error?: "rateLimited" | "invalid" }> {
  if (!z.uuid().safeParse(registrationId).success) return { ok: false, error: "invalid" };
  if (!(await rateLimit(`resend:${registrationId}`, 3, 900))) return { ok: false, error: "rateLimited" };
  const db = createAdminClient();
  const { data: reg } = await db
    .from("registrations")
    .select("id, name, email, locale, token_version, status, event:events!inner(id, title, slug, org:organizations!inner(id, name, primary_color, logo_url))")
    .eq("id", registrationId)
    .maybeSingle();
  if (!reg || reg.status !== "pending_verification") return { ok: false, error: "invalid" };
  await issueVerification(reg, reg.event, reg.event.org);
  return { ok: true };
}

/** One-click confirmation from the emailed link (explicit button, never on GET). */
export async function confirmByLink(token: string) {
  const reg = await registrationFromToken("confirm", token);
  if (!reg) return { ok: false as const };
  if (reg.status === "pending_verification") await finalizeVerification(reg.id);
  redirect(ticketPath(registrationLinks(reg.event.slug, reg).ticket));
}

/** Cancel via the signed link in the email / ticket page. */
export async function cancelByLink(token: string): Promise<{ ok: boolean; error?: "invalid" | "rateLimited" }> {
  if (!(await rateLimit(`cancel:ip:${await clientIp()}`, 20, 600))) return { ok: false, error: "rateLimited" };
  const reg = await registrationFromToken("cancel", token);
  if (!reg) return { ok: false, error: "invalid" };
  if (reg.status !== "cancelled") await cancelAndPromote(reg.id);
  return { ok: true };
}

/** Signed-in participant cancelling from "My events". */
export async function cancelMyRegistration(registrationId: string): Promise<{ ok: boolean }> {
  const user = await getCurrentUser();
  if (!user || !z.uuid().safeParse(registrationId).success) return { ok: false };
  const { data: reg } = await createAdminClient().from("registrations").select("id, user_id, status").eq("id", registrationId).maybeSingle();
  if (!reg || reg.user_id !== user.id) return { ok: false };
  if (reg.status !== "cancelled") await cancelAndPromote(reg.id);
  return { ok: true };
}
