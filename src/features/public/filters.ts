import { TZDate } from "@date-fns/tz";
import { endOfDay, endOfMonth, endOfWeek, startOfDay } from "date-fns";

/**
 * Landing-page filters live in the URL (?q=&group=&when=&format=&available=1)
 * so any filtered view can be shared. Parsing is forgiving: unknown values
 * are ignored rather than erroring.
 */
export type When = "today" | "week" | "month" | "custom";
export type Filters = {
  q: string;
  group: string | null; // group slug
  category: string | null;
  tag: string | null;
  when: When | null;
  from: string | null; // YYYY-MM-DD (custom range, org timezone)
  to: string | null;
  format: "online" | "in_person" | null;
  available: boolean;
  page: number;
};

type Params = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const SLUGISH = /^[a-z0-9-]{1,60}$/;

export function parseFilters(params: Params): Filters {
  const when = one(params.when);
  const format = one(params.format);
  const page = Number.parseInt(one(params.page), 10);
  const from = one(params.from);
  const to = one(params.to);
  return {
    // characters that have meaning in PostgREST filter syntax are dropped
    q: one(params.q).replace(/[%,()*\\:"'.]/g, " ").replace(/\s+/g, " ").trim().slice(0, 80),
    group: SLUGISH.test(one(params.group)) ? one(params.group) : null,
    category: one(params.category).trim().slice(0, 60).replace(/[%,()*\\]/g, "") || null,
    tag: SLUGISH.test(one(params.tag).toLowerCase()) ? one(params.tag).toLowerCase() : null,
    when: ["today", "week", "month", "custom"].includes(when) ? (when as When) : null,
    from: DATE_RE.test(from) ? from : null,
    to: DATE_RE.test(to) ? to : null,
    format: format === "online" || format === "in_person" ? format : null,
    available: one(params.available) === "1",
    page: Number.isFinite(page) && page > 1 ? Math.min(page, 500) : 1,
  };
}

export function hasActiveFilters(f: Filters) {
  return Boolean(f.q || f.group || f.category || f.tag || f.when || f.format || f.available);
}

/** Serializes filters back to a query string (for links like pagination). */
export function filtersToQuery(f: Partial<Filters>) {
  const sp = new URLSearchParams();
  if (f.q) sp.set("q", f.q);
  if (f.group) sp.set("group", f.group);
  if (f.category) sp.set("category", f.category);
  if (f.tag) sp.set("tag", f.tag);
  if (f.when) sp.set("when", f.when);
  if (f.when === "custom" && f.from) sp.set("from", f.from);
  if (f.when === "custom" && f.to) sp.set("to", f.to);
  if (f.format) sp.set("format", f.format);
  if (f.available) sp.set("available", "1");
  if (f.page && f.page > 1) sp.set("page", String(f.page));
  const s = sp.toString();
  return s ? `?${s}` : "";
}

/**
 * The time window an event must overlap, in UTC, for a "when" filter.
 * Calendar-based in the org's timezone: "this week" ends Sunday night there.
 */
export function dateWindow(f: Pick<Filters, "when" | "from" | "to">, timeZone: string, now = new Date()): { start: string; end: string | null } {
  const zNow = new TZDate(now, timeZone);
  const iso = (d: Date) => new Date(d.getTime()).toISOString();
  switch (f.when) {
    case "today":
      return { start: iso(now), end: iso(endOfDay(zNow)) };
    case "week":
      return { start: iso(now), end: iso(endOfWeek(zNow, { weekStartsOn: 1 })) };
    case "month":
      return { start: iso(now), end: iso(endOfMonth(zNow)) };
    case "custom": {
      const day = (s: string) => {
        const [y, m, d] = s.split("-").map(Number);
        return new TZDate(y, m - 1, d, timeZone);
      };
      const start = f.from ? startOfDay(day(f.from)) : zNow;
      const end = f.to ? endOfDay(day(f.to)) : null;
      // never show past events in the upcoming list
      return { start: iso(start.getTime() < now.getTime() ? now : start), end: end ? iso(end) : null };
    }
    default:
      return { start: iso(now), end: null };
  }
}
