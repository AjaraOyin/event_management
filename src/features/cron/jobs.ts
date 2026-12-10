import "server-only";
import { drainOutbox, enqueueEmails, type DrainResult, type QueuedEmail } from "@/lib/email";
import { feedbackRequestEmail, reminderEmail } from "@/lib/email/templates/followup";
import { createAdminClient } from "@/lib/supabase/admin";
import { registrationLinks } from "@/lib/tickets.server";
import { FEEDBACK_WINDOW_DAYS, feedbackDue, reminderDue } from "./windows";

type Db = ReturnType<typeof createAdminClient>;

const EVENT_COLUMNS =
  "id, slug, title, starts_at, ends_at, timezone, status, location_type, venue, address, online_url, checked_in_count, org:organizations!inner(id, name, primary_color, logo_url)";
const PAGE = 500;

/** Reads every row of a filtered query, PAGE at a time (PostgREST caps responses at 1000 rows). */
async function allRows<T>(page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>) {
  const out: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await page(from, from + PAGE - 1);
    if (error) throw new Error(error.message);
    out.push(...(data ?? []));
    if (!data || data.length < PAGE) return out;
  }
}

/** D13: the stored status follows the clock (tabs already compute it from time). */
export async function completePastEvents(db: Db, now: Date) {
  const { data, error } = await db
    .from("events")
    .update({ status: "completed" })
    .eq("status", "published")
    .lt("ends_at", now.toISOString())
    .select("id");
  if (error) throw new Error(error.message);
  return data.length;
}

/** Queues "see you tomorrow / today" emails for confirmed registrants who haven't had one. */
export async function queueReminders(db: Db, now: Date) {
  const { data: events, error } = await db
    .from("events")
    .select(EVENT_COLUMNS)
    .eq("status", "published")
    .gt("starts_at", now.toISOString())
    .lt("starts_at", new Date(now.getTime() + 50 * 3_600_000).toISOString());
  if (error) throw new Error(error.message);

  let queued = 0;
  for (const event of events) {
    const due = reminderDue(event.starts_at, event.timezone, now);
    if (!due) continue;
    const regs = await allRows((from, to) =>
      db.from("registrations")
        .select("id, name, email, locale, token_version")
        .eq("event_id", event.id)
        .eq("status", "confirmed")
        .is("reminder_sent_at", null)
        .order("id")
        .range(from, to),
    );
    if (!regs.length) continue;

    const emails: QueuedEmail[] = regs.map((r) => {
      const links = registrationLinks(event.slug, r);
      return {
        type: "reminder",
        orgId: event.org.id,
        eventId: event.id,
        locale: r.locale,
        priority: 6,
        message: reminderEmail({
          locale: r.locale,
          to: { email: r.email, name: r.name },
          brand: { orgName: event.org.name, color: event.org.primary_color, logoUrl: event.org.logo_url },
          event,
          today: due.today,
          links: { ticket: links.ticket, cancel: links.cancel, qrImage: `${links.ticket}/qr.png` },
        }),
      };
    });
    queued += await markAndQueue(db, emails, regs.map((r) => r.id), "reminder_sent_at", now);
  }
  return queued;
}

/**
 * Queues "how was it?" emails after an event. Goes to people who checked in;
 * if the organizers didn't use check-in at all, to everyone confirmed.
 */
export async function queueFeedbackRequests(db: Db, now: Date) {
  const { data: events, error } = await db
    .from("events")
    .select(EVENT_COLUMNS)
    .in("status", ["published", "completed"])
    .lte("ends_at", now.toISOString())
    .gt("ends_at", new Date(now.getTime() - FEEDBACK_WINDOW_DAYS * 86_400_000).toISOString());
  if (error) throw new Error(error.message);

  let queued = 0;
  for (const event of events) {
    if (!feedbackDue(event.ends_at, now)) continue;
    const attendedOnly = event.checked_in_count > 0;
    const regs = await allRows((from, to) => {
      const q = db.from("registrations")
        .select(attendedOnly ? "id, name, email, locale, token_version, check_ins!inner(id)" : "id, name, email, locale, token_version")
        .eq("event_id", event.id)
        .eq("status", "confirmed")
        .is("feedback_requested_at", null)
        .order("id")
        .range(from, to);
      return q as unknown as PromiseLike<{ data: { id: string; name: string; email: string; locale: "en" | "fr"; token_version: number }[] | null; error: { message: string } | null }>;
    });
    if (!regs.length) continue;

    const emails: QueuedEmail[] = regs.map((r) => ({
      type: "feedback_request",
      orgId: event.org.id,
      eventId: event.id,
      locale: r.locale,
      priority: 8,
      message: feedbackRequestEmail({
        locale: r.locale,
        to: { email: r.email, name: r.name },
        brand: { orgName: event.org.name, color: event.org.primary_color, logoUrl: event.org.logo_url },
        event,
        url: registrationLinks(event.slug, r).feedback,
      }),
    }));
    queued += await markAndQueue(db, emails, regs.map((r) => r.id), "feedback_requested_at", now);
  }
  return queued;
}

/** Queue first, then mark: a crash in between can at worst re-queue, never silently drop. */
async function markAndQueue(db: Db, emails: QueuedEmail[], ids: string[], column: "reminder_sent_at" | "feedback_requested_at", now: Date) {
  const n = await enqueueEmails(emails);
  for (let i = 0; i < ids.length; i += 200) {
    const { error } = await db.from("registrations").update(column === "reminder_sent_at" ? { reminder_sent_at: now.toISOString() } : { feedback_requested_at: now.toISOString() }).in("id", ids.slice(i, i + 200));
    if (error) throw new Error(error.message);
  }
  return n;
}

/** Keeps the free database small: old rate-limit windows and old email bodies. */
export async function housekeeping(db: Db, now: Date) {
  const day = 86_400_000;
  await db.from("rate_limits").delete().lt("window_start", new Date(now.getTime() - 2 * day).toISOString());
  // Email bodies (with .ics attachments) are only needed while queued; keep the log row
  await db.from("email_outbox")
    .update({ payload: {} })
    .in("status", ["sent", "skipped", "failed"])
    .lt("created_at", new Date(now.getTime() - 30 * day).toISOString())
    .gt("created_at", new Date(now.getTime() - 45 * day).toISOString());
}

export type DailyReport = {
  ranAt: string;
  completed: number;
  reminders: number;
  feedbackRequests: number;
  outbox: DrainResult | null;
  errors: string[];
  ms: number;
};

/**
 * The once-a-day job (Vercel Hobby allows one cron run per day). Each step is
 * independent, so one failure doesn't stop the rest. Touching the database
 * also keeps the free Supabase project from pausing after a week idle.
 */
export async function runDailyJobs({ budgetMs = 240_000 }: { budgetMs?: number } = {}): Promise<DailyReport> {
  const started = Date.now();
  const now = new Date(started);
  const db = createAdminClient();
  const report: DailyReport = { ranAt: now.toISOString(), completed: 0, reminders: 0, feedbackRequests: 0, outbox: null, errors: [], ms: 0 };

  const step = async (name: string, fn: () => Promise<void>) => {
    try {
      await fn();
    } catch (e) {
      report.errors.push(`${name}: ${(e as Error).message}`);
      console.error(`[cron] ${name} failed`, e);
    }
  };

  await step("complete", async () => { report.completed = await completePastEvents(db, now); });
  await step("reminders", async () => { report.reminders = await queueReminders(db, now); });
  await step("feedback", async () => { report.feedbackRequests = await queueFeedbackRequests(db, now); });
  await step("drain", async () => { report.outbox = await drainOutbox({ deadline: started + budgetMs }); });
  await step("housekeeping", () => housekeeping(db, now));

  report.ms = Date.now() - started;
  return report;
}
