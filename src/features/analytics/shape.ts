import { TZDate } from "@date-fns/tz";
import { localDay } from "@/features/cron/windows";

/** Shapes the raw aggregates from `event_analytics` / `org_analytics` for charts. Pure, so it's unit-tested. */

export type EventAnalytics = {
  totals: { confirmed: number; waitlisted: number; cancelled: number; walk_ins: number; checked_in: number };
  methods: Partial<Record<"ticket" | "venue" | "manual", number>>;
  daily: { day: string; registrations: number; cancellations: number }[];
  checkins: { minute: number; count: number }[];
  feedback: { count: number; average: number | null; distribution: number[] };
};

export type OrgAnalytics = {
  totals: {
    events: number; registrations: number; checked_in: number;
    past_confirmed: number; past_checked_in: number;
    avg_rating: number | null; ratings: number;
  };
  groups: { id: string; name: string; color: string | null; archived: boolean; events: number; registrations: number; checked_in: number; last_event: string | null }[];
  top_events: { id: string; title: string; starts_at: string; group_name: string; confirmed: number; checked_in: number; rating: number | null }[];
  monthly: { month: string; events: number; registrations: number; checked_in: number }[];
};

/** Percentage (0–100, rounded) or null when there's nothing to divide by. */
export function percent(part: number, whole: number) {
  return whole > 0 ? Math.round((part / whole) * 100) : null;
}

function addDays(day: string, n: number) {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

/**
 * One point per day from the first registration until `until` (the event day,
 * or today if that's earlier), with the running total net of cancellations.
 * Long ranges are capped to the last `maxDays` days (the running total still
 * counts everything before).
 */
export function registrationTimeline(daily: EventAnalytics["daily"], until: string, maxDays = 120) {
  if (!daily.length) return [];
  const byDay = new Map(daily.map((d) => [d.day, d]));
  const first = daily[0].day;
  const last = daily[daily.length - 1].day > until ? daily[daily.length - 1].day : until;
  const out: { day: string; added: number; cancelled: number; total: number }[] = [];
  let total = 0;
  for (let day = first; day <= last; day = addDays(day, 1)) {
    const d = byDay.get(day);
    total += (d?.registrations ?? 0) - (d?.cancellations ?? 0);
    out.push({ day, added: d?.registrations ?? 0, cancelled: d?.cancellations ?? 0, total });
  }
  return out.slice(-maxDays);
}

/** Check-ins per 15-minute bucket, gaps filled, labelled with the local clock time. */
export function checkinHistogram(checkins: EventAnalytics["checkins"], startsAt: string, timeZone: string) {
  if (!checkins.length) return [];
  const sorted = [...checkins].sort((a, b) => a.minute - b.minute);
  const counts = new Map(sorted.map((c) => [c.minute, c.count]));
  const start = Date.parse(startsAt);
  const label = (minute: number) => {
    const t = new TZDate(start + minute * 60_000, timeZone);
    return `${String(t.getHours()).padStart(2, "0")}:${String(t.getMinutes()).padStart(2, "0")}`;
  };
  const out: { minute: number; label: string; until: string; count: number }[] = [];
  for (let m = sorted[0].minute; m <= sorted[sorted.length - 1].minute; m += 15) {
    out.push({ minute: m, label: label(m), until: label(m + 15), count: counts.get(m) ?? 0 });
  }
  return out;
}

/** "2026-03" → "Mar 2026" / "mars 2026" */
export function monthLabel(month: string, locale: string, withYear = true) {
  const [y, m] = month.split("-").map(Number);
  return new Intl.DateTimeFormat(locale, { month: "short", ...(withYear ? { year: "numeric" } : {}), timeZone: "UTC" }).format(new Date(Date.UTC(y, m - 1, 1)));
}

/** First instant of the month `months - 1` months before now's month, in the org timezone. */
export function rangeStart(months: number, timeZone: string, now = new Date()) {
  const local = new TZDate(now.getTime(), timeZone);
  return new TZDate(local.getFullYear(), local.getMonth() - (months - 1), 1, timeZone).toISOString();
}

export const RANGE_OPTIONS = [3, 6, 12] as const;
export function parseRange(value: unknown): (typeof RANGE_OPTIONS)[number] {
  const n = Number(value);
  return (RANGE_OPTIONS as readonly number[]).includes(n) ? (n as (typeof RANGE_OPTIONS)[number]) : 12;
}

/** The event's local day, or today if the event is still in the future. */
export function timelineEnd(startsAt: string, timeZone: string, now = new Date()) {
  const eventDay = localDay(startsAt, timeZone);
  const today = localDay(now, timeZone);
  return eventDay < today ? eventDay : today;
}
