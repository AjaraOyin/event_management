import { describe, expect, it } from "vitest";
import { feedbackDue, feedbackOpen, localDay, reminderDue } from "@/features/cron/windows";
import { checkinHistogram, monthLabel, parseRange, percent, rangeStart, registrationTimeline, timelineEnd } from "@/features/analytics/shape";
import { categoryFilter, describeAudit, isAuditCategory, lookupIds } from "@/features/audit/describe";
import { feedbackSchema } from "@/features/feedback/schema";
import { feedbackRequestEmail, reminderEmail } from "@/lib/email/templates/followup";

const KGL = "Africa/Kigali"; // UTC+2, no DST

describe("cron windows", () => {
  // cron runs at 05:00 UTC = 07:00 Kigali
  const run = new Date("2026-12-10T05:00:00Z");

  it("reminds for events later today or tomorrow (local), never past/soon/later", () => {
    expect(reminderDue("2026-12-10T16:00:00Z", KGL, run)).toEqual({ today: true });
    expect(reminderDue("2026-12-11T16:00:00Z", KGL, run)).toEqual({ today: false });
    // 23:30 local on the 11th is still "tomorrow"
    expect(reminderDue("2026-12-11T21:30:00Z", KGL, run)).toEqual({ today: false });
    // 00:30 local on the 12th is the day after tomorrow
    expect(reminderDue("2026-12-11T22:30:00Z", KGL, run)).toBeNull();
    // starts within the hour, or already started
    expect(reminderDue("2026-12-10T05:30:00Z", KGL, run)).toBeNull();
    expect(reminderDue("2026-12-10T04:00:00Z", KGL, run)).toBeNull();
  });

  it("uses the event's own timezone for 'tomorrow'", () => {
    // 2026-12-12 01:00 UTC is still the 11th in New York
    expect(reminderDue("2026-12-12T01:00:00Z", "America/New_York", run)).toEqual({ today: false });
    expect(reminderDue("2026-12-12T01:00:00Z", KGL, run)).toBeNull();
    expect(localDay("2026-12-12T01:00:00Z", "America/New_York")).toBe("2026-12-11");
  });

  it("asks for feedback for a week after the end, accepts it for 30 days", () => {
    expect(feedbackDue("2026-12-09T18:00:00Z", run)).toBe(true);
    expect(feedbackDue("2026-12-10T06:00:00Z", run)).toBe(false); // not over yet
    expect(feedbackDue("2026-12-02T18:00:00Z", run)).toBe(false); // > 7 days
    expect(feedbackOpen("2026-12-10T04:00:00Z", "2026-12-10T08:00:00Z", run)).toBe(true); // ongoing
    expect(feedbackOpen("2026-12-10T06:00:00Z", "2026-12-10T08:00:00Z", run)).toBe(false); // not started
    expect(feedbackOpen("2026-11-01T06:00:00Z", "2026-11-01T08:00:00Z", run)).toBe(false); // > 30 days
  });
});

describe("analytics shaping", () => {
  it("fills days and keeps a running total net of cancellations", () => {
    const out = registrationTimeline(
      [
        { day: "2026-12-01", registrations: 3, cancellations: 0 },
        { day: "2026-12-03", registrations: 2, cancellations: 1 },
      ],
      "2026-12-05",
    );
    expect(out.map((d) => d.day)).toEqual(["2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05"]);
    expect(out.map((d) => d.total)).toEqual([3, 3, 4, 4, 4]);
    expect(registrationTimeline([], "2026-12-05")).toEqual([]);
  });

  it("caps long timelines but keeps the true running total", () => {
    const out = registrationTimeline([{ day: "2026-01-01", registrations: 5, cancellations: 0 }], "2026-12-31", 10);
    expect(out).toHaveLength(10);
    expect(out[0].total).toBe(5);
  });

  it("buckets check-ins in local time with gaps filled", () => {
    const h = checkinHistogram([{ minute: 30, count: 4 }, { minute: -15, count: 2 }], "2026-12-10T16:00:00Z", KGL);
    expect(h.map((b) => [b.label, b.count])).toEqual([["17:45", 2], ["18:00", 0], ["18:15", 0], ["18:30", 4]]);
    expect(h[0].until).toBe("18:00");
  });

  it("percentages, ranges and labels", () => {
    expect(percent(1, 3)).toBe(33);
    expect(percent(1, 0)).toBeNull();
    expect(parseRange("6")).toBe(6);
    expect(parseRange("7")).toBe(12);
    expect(parseRange(undefined)).toBe(12);
    expect(rangeStart(3, KGL, new Date("2026-12-10T05:00:00Z"))).toBe("2026-10-01T00:00:00.000+02:00");
    expect(monthLabel("2026-03", "en")).toBe("Mar 2026");
    expect(monthLabel("2026-03", "fr", false)).toBe("mars");
    expect(timelineEnd("2027-01-05T10:00:00Z", KGL, new Date("2026-12-10T05:00:00Z"))).toBe("2026-12-10");
    expect(timelineEnd("2026-11-05T10:00:00Z", KGL, new Date("2026-12-10T05:00:00Z"))).toBe("2026-11-05");
  });
});

describe("audit log", () => {
  const lookups = {
    events: new Map([["e1", "Robotics night"]]),
    groups: new Map([["g1", "Robotics Club"]]),
    people: new Map([["u1", "Ada"], ["u2", "Grace"]]),
  };

  it("builds category filters and validates categories", () => {
    expect(categoryFilter("exports")).toBe("action.like.export.*");
    expect(categoryFilter("events")).toBe("action.like.events.*,action.like.event.*,action.like.flyer.*");
    expect(isAuditCategory("team")).toBe(true);
    expect(isAuditCategory("toString")).toBe(false);
  });

  it("names targets, links live events and lists changed fields", () => {
    const d = describeAudit(
      { action: "events.update", entity_type: "events", entity_id: "e1", metadata: { changed: { status: { from: "published", to: "completed" }, updated_at: { from: 1, to: 2 } } } },
      lookups,
    );
    expect(d.target).toBe("Robotics night");
    expect(d.href).toBe("/dashboard/events/e1");
    expect(d.changes).toEqual([{ field: "status", from: "published", to: "completed" }]);

    const deleted = describeAudit({ action: "events.delete", entity_type: "events", entity_id: "gone", metadata: { row: { title: "Old talk" } } }, lookups);
    expect(deleted).toMatchObject({ target: "Old talk", href: null });

    const member = describeAudit({ action: "memberships.insert", entity_type: "memberships", entity_id: "m1", metadata: { row: { user_id: "u2", role: "moderator" } } }, lookups);
    expect(member.target).toBe("Grace (moderator)");

    const exp = describeAudit({ action: "export.registrations", entity_type: "events", entity_id: "e1", metadata: { format: "xlsx", rows: 12 } }, lookups);
    expect(exp.extras).toEqual(["format: xlsx", "rows: 12"]);
  });

  it("collects ids to resolve", () => {
    const ids = lookupIds([
      { actor_id: "u1", action: "groups.update", entity_type: "groups", entity_id: "g1", metadata: {} },
      { actor_id: null, action: "memberships.delete", entity_type: "memberships", entity_id: "m1", metadata: { row: { user_id: "u2" } } },
      { actor_id: "u1", action: "flyer.create", entity_type: "event", entity_id: "e1", metadata: {} },
    ]);
    expect(ids).toEqual({ events: ["e1"], groups: ["g1"], people: ["u1", "u2"] });
  });
});

describe("feedback", () => {
  it("validates rating and trims comments", () => {
    expect(feedbackSchema.parse({ rating: 4, comment: "  great  " })).toEqual({ rating: 4, comment: "great" });
    expect(feedbackSchema.parse({ rating: 5, comment: "   " }).comment).toBeNull();
    expect(feedbackSchema.safeParse({ rating: 0 }).success).toBe(false);
    expect(feedbackSchema.safeParse({ rating: 6 }).success).toBe(false);
    expect(feedbackSchema.safeParse({ rating: 3.5 }).success).toBe(false);
    expect(feedbackSchema.safeParse({ rating: 3, comment: "x".repeat(2001) }).success).toBe(false);
  });
});

describe("follow-up emails", () => {
  const brand = { orgName: "Demo <Uni>", color: "#4F46E5" };
  const event = {
    id: "e1", title: "Drones & <script>", slug: "drones", starts_at: "2026-12-11T16:00:00Z", ends_at: "2026-12-11T18:00:00Z",
    timezone: KGL, location_type: "hybrid" as const, venue: "Hall A", address: null, online_url: "https://meet.example/x",
  };

  it("reminder: escaped, localized, includes ticket, cancel and online link", () => {
    const m = reminderEmail({ locale: "fr", to: { email: "a@b.c", name: "Zoé" }, brand, event, today: false, links: { ticket: "https://x/t", cancel: "https://x/c", qrImage: "https://x/t/qr.png" } });
    expect(m.subject).toBe("Demain : Drones & <script>");
    expect(m.html).not.toContain("<script>");
    expect(m.html).toContain("Drones &amp; &lt;script&gt;");
    expect(m.html).toContain("https://meet.example/x");
    expect(m.text).toContain("https://x/c");
    expect(m.html).toContain("qr.png");
  });

  it("feedback request: five one-tap rating links", () => {
    const m = feedbackRequestEmail({ locale: "en", to: { email: "a@b.c", name: "Sam" }, brand, event, url: "https://x/f/tok" });
    expect(m.subject).toBe("How was Drones & <script>?");
    for (const n of [1, 2, 3, 4, 5]) expect(m.html).toContain(`https://x/f/tok?rating=${n}`);
  });
});
