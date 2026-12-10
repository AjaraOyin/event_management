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

export type QueuedEmail = {
  type: EmailType;
  orgId: string | null;
  eventId?: string | null;
  locale: "en" | "fr";
  message: OutgoingEmail;
  priority?: number;
};

/**
 * Queues bulk mail (reminders, feedback requests) without sending it.
 * `drainOutbox()` delivers it within the daily quota, most urgent first.
 */
export async function enqueueEmails(items: QueuedEmail[]) {
  if (items.length === 0) return 0;
  const rows = items.map((i) => ({
    org_id: i.orgId,
    event_id: i.eventId ?? null,
    type: i.type,
    to_email: i.message.to.email,
    locale: i.locale,
    priority: i.priority ?? 9,
    status: "queued" as const,
    payload: {
      subject: i.message.subject,
      html: i.message.html,
      text: i.message.text,
      to_name: i.message.to.name ?? null,
      attachments: i.message.attachments ?? [],
    },
  }));
  const db = createAdminClient();
  for (let i = 0; i < rows.length; i += 200) {
    const { error } = await db.from("email_outbox").insert(rows.slice(i, i + 200));
    if (error) throw new Error(`email_outbox enqueue failed: ${error.message}`);
  }
  return rows.length;
}

export type DrainResult = { sent: number; skipped: number; failed: number; retry: number; leftQueued: number; stoppedBy: "empty" | "quota" | "time" };

const MAX_ATTEMPTS = 5;

/**
 * Sends queued mail that is due, by priority then age, until the queue is
 * empty, the platform-wide daily quota is used up, or the time budget runs
 * out. Whatever is left stays queued for the next run.
 *
 * Rows are claimed (queued → sending) before sending, so two overlapping
 * runs never send the same row twice.
 */
export async function drainOutbox({ deadline, now = () => Date.now() }: { deadline: number; now?: () => number }): Promise<DrainResult> {
  const db = createAdminClient();
  const env = serverEnv();
  const p = provider();
  const from = { email: env.EMAIL_FROM_ADDRESS ?? "noreply@gather.test", name: env.EMAIL_FROM_NAME };
  const result: DrainResult = { sent: 0, skipped: 0, failed: 0, retry: 0, leftQueued: 0, stoppedBy: "empty" };

  // A run that crashed mid-send leaves rows in "sending"; give them another go.
  await db.from("email_outbox")
    .update({ status: "queued", last_error: "interrupted; retrying" })
    .eq("status", "sending")
    .lt("created_at", new Date(now() - 60 * 60_000).toISOString());

  let remaining = Math.max(env.EMAIL_DAILY_LIMIT - (await emailsSentToday()), 0);

  while (true) {
    if (remaining <= 0) { result.stoppedBy = "quota"; break; }
    if (now() > deadline) { result.stoppedBy = "time"; break; }

    const { data: batch } = await db
      .from("email_outbox")
      .select("id")
      .eq("status", "queued")
      .lte("scheduled_for", new Date(now()).toISOString())
      .order("priority")
      .order("scheduled_for")
      .limit(Math.min(remaining, 25));
    if (!batch?.length) break;

    const { data: claimed, error: claimError } = await db
      .from("email_outbox")
      .update({ status: "sending" })
      .in("id", batch.map((r) => r.id))
      .eq("status", "queued")
      .select("id, type, to_email, attempts, payload, priority, scheduled_for, event:events(starts_at, status)");
    // Never spin on a failing claim until the deadline
    if (claimError) throw new Error(`email_outbox claim failed: ${claimError.message}`);
    claimed.sort((x, y) => x.priority - y.priority || x.scheduled_for.localeCompare(y.scheduled_for));

    for (const row of claimed) {
      const attempts = row.attempts + 1;
      const done = (patch: { status: "sent" | "queued" | "skipped" | "failed"; last_error?: string | null; provider_id?: string; scheduled_for?: string }) =>
        db.from("email_outbox").update({ ...patch, attempts, sent_at: patch.status === "sent" ? new Date().toISOString() : null }).eq("id", row.id);

      // Stale bulk mail: a reminder after the start, or anything for a cancelled event
      const stale = row.event && (row.event.status === "cancelled" || (row.type === "reminder" && Date.parse(row.event.starts_at) <= now()));
      if (stale) {
        await done({ status: "skipped", last_error: row.event?.status === "cancelled" ? "event cancelled" : "event already started" });
        result.skipped++;
        continue;
      }
      if (p.deliversForReal && isReservedEmail(row.to_email)) {
        await done({ status: "skipped", last_error: "reserved test domain" });
        result.skipped++;
        continue;
      }
      // Out of time or quota mid-batch: put the claimed rest back untouched
      if (remaining <= 0 || now() > deadline) {
        await db.from("email_outbox").update({ status: "queued" }).eq("id", row.id);
        continue;
      }

      const payload = row.payload as { subject: string; html: string; text: string; to_name: string | null; attachments?: OutgoingEmail["attachments"] };
      const res = await p.send(from, {
        to: { email: row.to_email, name: payload.to_name },
        subject: payload.subject,
        html: payload.html,
        text: payload.text,
        attachments: payload.attachments?.length ? payload.attachments : undefined,
      });
      if (res.ok) {
        await done({ status: "sent", provider_id: res.providerId, last_error: null });
        result.sent++;
        remaining--;
      } else if (res.retryable && attempts < MAX_ATTEMPTS) {
        await done({ status: "queued", last_error: res.error, scheduled_for: new Date(now() + 15 * 60_000).toISOString() });
        result.retry++;
      } else {
        await done({ status: "failed", last_error: res.error });
        result.failed++;
      }
    }
  }

  const { count } = await db.from("email_outbox").select("id", { count: "exact", head: true }).eq("status", "queued");
  result.leftQueued = count ?? 0;
  if (result.stoppedBy === "empty" && result.leftQueued > 0 && remaining <= 0) result.stoppedBy = "quota";
  return result;
}
