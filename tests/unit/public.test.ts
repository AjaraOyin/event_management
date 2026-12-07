import { describe, expect, it } from "vitest";
import { dateWindow, filtersToQuery, hasActiveFilters, parseFilters } from "@/features/public/filters";
import { buildIcs, escapeIcsText, foldIcsLine, googleCalendarUrl } from "@/lib/ics";

describe("landing filters (URL)", () => {
  it("parses a shared URL and round-trips it", () => {
    const f = parseFilters({ q: "robot", group: "robotics", when: "week", format: "online", available: "1", page: "2" });
    expect(f).toMatchObject({ q: "robot", group: "robotics", when: "week", format: "online", available: true, page: 2 });
    expect(filtersToQuery(f)).toBe("?q=robot&group=robotics&when=week&format=online&available=1&page=2");
  });
  it("ignores junk and strips filter-syntax characters from search", () => {
    const f = parseFilters({ q: "a,b)or(x.ilike*%", group: "Bad Slug!", when: "yesterday", format: "space", page: "-3" });
    expect(f.q).toBe("a b or x ilike");
    expect(f).toMatchObject({ group: null, when: null, format: null, page: 1 });
    expect(hasActiveFilters(parseFilters({}))).toBe(false);
  });
  it("keeps custom dates only when valid", () => {
    expect(parseFilters({ when: "custom", from: "2026-12-01", to: "nope" })).toMatchObject({ from: "2026-12-01", to: null });
  });
});

describe("date windows in the org timezone", () => {
  // Wednesday 9 Dec 2026, 22:30 UTC = Thursday 00:30 in Kigali (UTC+2)
  const now = new Date("2026-12-09T22:30:00Z");
  it("'today' ends at midnight in Kigali, not UTC", () => {
    expect(dateWindow({ when: "today", from: null, to: null }, "Africa/Kigali", now).end).toBe("2026-12-10T21:59:59.999Z");
  });
  it("'this week' ends Sunday night (Monday-first weeks)", () => {
    expect(dateWindow({ when: "week", from: null, to: null }, "Africa/Kigali", now).end).toBe("2026-12-13T21:59:59.999Z");
  });
  it("'this month' ends on the last day of the month", () => {
    expect(dateWindow({ when: "month", from: null, to: null }, "Africa/Kigali", now).end).toBe("2026-12-31T21:59:59.999Z");
  });
  it("custom ranges never start in the past", () => {
    const w = dateWindow({ when: "custom", from: "2026-01-01", to: "2026-12-20" }, "Africa/Kigali", now);
    expect(w.start).toBe(now.toISOString());
    expect(w.end).toBe("2026-12-20T21:59:59.999Z");
  });
});

describe(".ics calendar file", () => {
  const ics = buildIcs(
    {
      uid: "abc@gather", title: "Robotics, Night; Edition", description: "Line one\nLine two", location: "Lab B204, Kigali",
      url: "https://gather.app/e/robotics", start: "2026-12-12T16:00:00Z", end: "2026-12-12T18:00:00Z",
    },
    new Date("2026-12-01T00:00:00Z"),
  );
  it("uses UTC times and CRLF line endings", () => {
    expect(ics).toContain("DTSTART:20261212T160000Z\r\n");
    expect(ics).toContain("DTEND:20261212T180000Z\r\n");
    expect(ics.split("\r\n")[0]).toBe("BEGIN:VCALENDAR");
  });
  it("escapes special characters", () => {
    expect(ics).toContain("SUMMARY:Robotics\\, Night\\; Edition");
    expect(ics).toContain("DESCRIPTION:Line one\\nLine two");
    expect(escapeIcsText("a\\b")).toBe("a\\\\b");
  });
  it("folds long lines at 75 octets without splitting characters", () => {
    const long = "DESCRIPTION:" + "é".repeat(80);
    const folded = foldIcsLine(long);
    for (const part of folded.split("\r\n")) expect(Buffer.byteLength(part, "utf8")).toBeLessThanOrEqual(75);
    expect(folded.replace(/\r\n /g, "")).toBe(long);
  });
  it("builds a Google Calendar link", () => {
    const url = new URL(googleCalendarUrl({ title: "Talk", start: "2026-12-12T16:00:00Z", end: "2026-12-12T18:00:00Z" }));
    expect(url.searchParams.get("dates")).toBe("20261212T160000Z/20261212T180000Z");
  });
});
