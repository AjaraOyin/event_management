import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { serverEnv } from "@/lib/env.server";
import { isReservedEmail } from "./reserved";
import { brevoProvider, consoleProvider, mailpitProvider, type EmailProvider, type OutgoingEmail } from "./providers";

/**
 * One entry point for every email the app sends.
 *
 * - Every message is recorded in `email_outbox` (log + quota counter).
 * - The daily quota is platform-wide (one provider account for all orgs).
 *   Over quota, the message stays `queued` for tomorrow instead of being
 *   dropped; the daily cron (Phase 9) drains the queue.
 * - Reserved test domains (seed data) are never sent through a real provider.
 */

export type EmailType =
  | "moderator_invite" | "registration_confirmed" | "verify_code" | "waitlist_promoted"
  | "event_updated" | "event_cancelled" | "reminder" | "feedback_request" | "announcement";

export type SendResult =
  | { status: "sent"; id: string }
  | { status: "queued"; id: string; reason: "quota" | "provider_error" }
  | { status: "skipped"; id: string; reason: "test_domain" }
  | { status: "failed"; id: string; error: string };


function provider(): EmailProvider {
  const env = serverEnv();
  if (env.EMAIL_PROVIDER === "brevo") {
    if (!env.BREVO_API_KEY) throw new Error("EMAIL_PROVIDER=brevo but BREVO_API_KEY is empty");
    return brevoProvider(env.BREVO_API_KEY);
  }
  if (env.EMAIL_PROVIDER === "mailpit") return mailpitProvider();
  return consoleProvider;
}

function startOfUtcDay(d = new Date()) {
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())).toISOString();
}

/** Emails actually sent today (UTC), across all orgs. */
export async function emailsSentToday() {
  const { count } = await createAdminClient()
    .from("email_outbox")
    .select("id", { count: "exact", head: true })
    .eq("status", "sent")
    .gte("sent_at", startOfUtcDay());
  return count ?? 0;
}

export async function emailQuota() {
  const limit = serverEnv().EMAIL_DAILY_LIMIT;
  const sent = await emailsSentToday();
  return { sent, limit, remaining: Math.max(limit - sent, 0) };
}

export async function sendEmail(input: {
  type: EmailType;
  orgId: string | null;
  eventId?: string | null;
  locale: "en" | "fr";
  message: OutgoingEmail;
  /** 1 = must go now (codes, tickets, invites) … 9 = bulk */
  priority?: number;
}): Promise<SendResult> {
  const db = createAdminClient();
  const env = serverEnv();
  const p = provider();

  const { data: row, error } = await db
    .from("email_outbox")
    .insert({
      org_id: input.orgId,
      event_id: input.eventId ?? null,
      type: input.type,
      to_email: input.message.to.email,
      locale: input.locale,
      priority: input.priority ?? 1,
      status: "sending",
      payload: {
        subject: input.message.subject,
        html: input.message.html,
        text: input.message.text,
        to_name: input.message.to.name ?? null,
        attachments: input.message.attachments ?? [],
      },
    })
    .select("id")
    .single();
  if (error || !row) throw new Error(`email_outbox insert failed: ${error?.message}`);

  const finish = (patch: { status: "sent" | "queued" | "skipped" | "failed"; last_error?: string; provider_id?: string; scheduled_for?: string }) =>
    db.from("email_outbox").update({
      ...patch,
      attempts: 1,
      sent_at: patch.status === "sent" ? new Date().toISOString() : null,
    }).eq("id", row.id);

  if (p.deliversForReal && isReservedEmail(input.message.to.email)) {
    await finish({ status: "skipped", last_error: "reserved test domain" });
    return { status: "skipped", id: row.id, reason: "test_domain" };
  }

  if ((await emailsSentToday()) >= env.EMAIL_DAILY_LIMIT) {
    const tomorrow = new Date(Date.parse(startOfUtcDay()) + 86_400_000).toISOString();
    await finish({ status: "queued", last_error: "daily quota reached", scheduled_for: tomorrow });
    return { status: "queued", id: row.id, reason: "quota" };
  }

  const res = await p.send({ email: env.EMAIL_FROM_ADDRESS ?? "noreply@gather.test", name: env.EMAIL_FROM_NAME }, input.message);
  if (res.ok) {
    await finish({ status: "sent", provider_id: res.providerId });
    return { status: "sent", id: row.id };
  }
  if (res.retryable) {
    await finish({ status: "queued", last_error: res.error, scheduled_for: new Date(Date.now() + 15 * 60_000).toISOString() });
    return { status: "queued", id: row.id, reason: "provider_error" };
  }
  await finish({ status: "failed", last_error: res.error });
  return { status: "failed", id: row.id, error: res.error };
}
