import { describe, expect, it } from "vitest";
import { utcToWallTime, wallTimeToUtc } from "@/lib/datetime";
import { htmlToText, sanitizeDescription } from "@/lib/sanitize";
import { extractTicketToken, parseToken, signToken, verifyToken } from "@/lib/tickets";
import { eventFormSchema, type EventFormValues } from "@/features/events/schema";

describe("wall time <-> UTC", () => {
  it("converts Kigali (UTC+2, no DST)", () => {
    expect(wallTimeToUtc("2026-12-12T18:00", "Africa/Kigali")).toBe("2026-12-12T16:00:00.000Z");
    expect(utcToWallTime("2026-12-12T16:00:00.000Z", "Africa/Kigali")).toBe("2026-12-12T18:00");
  });
  it("handles daylight saving time (Paris summer vs winter)", () => {
    expect(wallTimeToUtc("2026-07-01T18:00", "Europe/Paris")).toBe("2026-07-01T16:00:00.000Z");
    expect(wallTimeToUtc("2026-12-01T18:00", "Europe/Paris")).toBe("2026-12-01T17:00:00.000Z");
  });
  it("round-trips", () => {
    for (const tz of ["Africa/Lagos", "America/New_York", "Asia/Kolkata"]) {
      expect(utcToWallTime(wallTimeToUtc("2026-03-15T09:30", tz), tz)).toBe("2026-03-15T09:30");
    }
  });
  it("rejects garbage", () => {
    expect(() => wallTimeToUtc("tomorrow", "Africa/Kigali")).toThrow();
  });
});

describe("description sanitizing", () => {
  it("strips scripts, event handlers and javascript: links", () => {
    const dirty = `<p onclick="steal()">Hi<script>alert(1)</script></p><a href="javascript:alert(1)">x</a><img src=x onerror=alert(1)>`;
    const clean = sanitizeDescription(dirty);
    expect(clean).toBe("<p>Hi</p>");
  });
  it("keeps formatting and makes links safe", () => {
    const clean = sanitizeDescription(`<h1>Title</h1><p><b>Bold</b> <a href="https://x.org">link</a></p><ul><li>one</li></ul>`);
    expect(clean).toContain("<h2>Title</h2>");
    expect(clean).toContain("<strong>Bold</strong>");
    expect(clean).toContain('<a href="https://x.org" target="_blank" rel="noopener noreferrer nofollow">link</a>');
    expect(clean).toContain("<ul><li>one</li></ul>");
  });
  it("treats an emptied editor as empty", () => {
    expect(sanitizeDescription("<p></p>")).toBe("");
  });
  it("produces plain text for emails and .ics", () => {
    expect(htmlToText("<p>Hello &amp; welcome</p><ul><li>One</li><li>Two</li></ul>")).toBe("Hello & welcome\nOne\nTwo");
    expect(htmlToText("<p>abcdefghij</p>", 5)).toBe("abcd…");
  });
});

describe("signed registration links", () => {
  const secret = "test-secret-that-is-at-least-32-characters";
  const reg = { id: "6f1c2a9e-1b2c-4d5e-8f90-0a1b2c3d4e5f", token_version: 1 };

  it("round-trips and verifies", () => {
    const token = signToken(secret, "ticket", reg);
    expect(token).toMatch(/^[A-Za-z0-9_-]{22}\.[A-Za-z0-9_-]{22}$/);
    const parsed = parseToken(token)!;
    expect(parsed.id).toBe(reg.id);
    expect(verifyToken(secret, "ticket", parsed.signature, reg)).toBe(true);
  });
  it("can't be reused for another purpose, after revocation, or with another secret", () => {
    const parsed = parseToken(signToken(secret, "ticket", reg))!;
    expect(verifyToken(secret, "cancel", parsed.signature, reg)).toBe(false);
    expect(verifyToken(secret, "ticket", parsed.signature, { ...reg, token_version: 2 })).toBe(false);
    expect(verifyToken("another-secret-that-is-also-32-chars-long", "ticket", parsed.signature, reg)).toBe(false);
  });
  it("rejects tampering and junk", () => {
    const token = signToken(secret, "ticket", reg);
    const tampered = token.slice(0, -1) + (token.endsWith("A") ? "B" : "A");
    expect(verifyToken(secret, "ticket", parseToken(tampered)!.signature, reg)).toBe(false);
    expect(parseToken("not-a-token")).toBeNull();
  });
  it("finds the token inside a scanned ticket URL", () => {
    const token = signToken(secret, "ticket", reg);
    expect(extractTicketToken(`https://gather.app/e/chess-1a2b/ticket/${token}`)).toBe(token);
    expect(extractTicketToken(token)).toBe(token);
    expect(extractTicketToken("https://evil.example/whatever")).toBeNull();
  });
});

describe("event form validation", () => {
  const base: EventFormValues = {
    title: "Robotics night", group_id: "6f1c2a9e-1b2c-4d5e-8f90-0a1b2c3d4e5f", description_html: "", content_locale: "en",
    starts_at_local: "2026-12-12T18:00", ends_at_local: "2026-12-12T20:00", timezone: "Africa/Kigali",
    location_type: "in_person", venue: "Lab", capacity: null, waitlist_enabled: true, registration_mode: "open",
    checkin_method: "ticket", checkin_opens_minutes: 30, allow_walk_ins: false, questions: [], tags: [],
  };
  const issues = (v: Partial<EventFormValues>) => {
    const r = eventFormSchema.safeParse({ ...base, ...v });
    return r.success ? [] : r.error.issues.map((i) => `${i.path.join(".")}:${i.message}`);
  };

  it("accepts a valid event", () => expect(issues({})).toEqual([]));
  it("requires the end after the start", () => expect(issues({ ends_at_local: "2026-12-12T17:00" })).toContain("ends_at_local:endBeforeStart"));
  it("requires a venue in person and a link online", () => {
    expect(issues({ venue: "" })).toContain("venue:required");
    expect(issues({ location_type: "online", venue: "" })).toContain("online_url:required");
  });
  it("rejects an unknown timezone and a deadline after the end", () => {
    expect(issues({ timezone: "Mars/Base" }).some((i) => i.startsWith("timezone"))).toBe(true);
    expect(issues({ registration_deadline_local: "2026-12-13T10:00" })).toContain("registration_deadline_local:deadlineAfterEnd");
  });
  it("needs two choices for choice questions, ignoring blank lines", () => {
    expect(issues({ questions: [{ label: "Size?", type: "single_choice", options: ["S", "", "  "], required: true }] })).toContain("questions.0.options:minOptions");
    const ok = eventFormSchema.parse({ ...base, questions: [{ label: "Size?", type: "single_choice", options: ["S", "", "M", "S"] }] });
    expect(ok.questions[0].options).toEqual(["S", "M"]);
  });
  it("only accepts http(s) online links", () => {
    expect(issues({ location_type: "online", online_url: "javascript:alert(1)" }).some((i) => i.startsWith("online_url"))).toBe(true);
  });
});
