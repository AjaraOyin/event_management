import { TZDate } from "@date-fns/tz";

/** Calendar day (YYYY-MM-DD) of an instant in a timezone. */
export function localDay(at: Date | string | number, timeZone: string) {
  const d = new TZDate(new Date(at).getTime(), timeZone);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function nextDay(day: string) {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10);
}

/**
 * The cron runs once a day (Vercel Hobby), so "24 hours before" becomes
 * "the morning before": an event gets its reminder on the run where it
 * starts later today or tomorrow, in the event's own timezone. Events that
 * start within the next hour are left alone (the email would arrive late).
 */
export function reminderDue(startsAt: string, timeZone: string, now: Date): { today: boolean } | null {
  const start = Date.parse(startsAt);
  if (start <= now.getTime() + 60 * 60_000) return null;
  const today = localDay(now, timeZone);
  const day = localDay(start, timeZone);
  if (day === today) return { today: true };
  if (day === nextDay(today)) return { today: false };
  return null;
}

export const FEEDBACK_WINDOW_DAYS = 7;

/** Feedback requests go out on the first run after the event ends, for up to a week. */
export function feedbackDue(endsAt: string, now: Date) {
  const end = Date.parse(endsAt);
  return end <= now.getTime() && end > now.getTime() - FEEDBACK_WINDOW_DAYS * 86_400_000;
}

/** Feedback can be given once the event has started, until 30 days after it ends. */
export const FEEDBACK_OPEN_DAYS = 30;
export function feedbackOpen(startsAt: string, endsAt: string, now: Date) {
  return Date.parse(startsAt) <= now.getTime() && now.getTime() - Date.parse(endsAt) <= FEEDBACK_OPEN_DAYS * 86_400_000;
}
