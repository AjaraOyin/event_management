import { describe, expect, it } from "vitest";
import { dateBadge, eventPhase, formatEventStart } from "@/lib/dates";

describe("dates", () => {
  // 16:00 UTC == 18:00 in Kigali (UTC+2, no DST)
  const iso = "2026-12-12T16:00:00.000Z";

  it("formats in the event timezone, not the server's", () => {
    expect(formatEventStart(iso, "Africa/Kigali", "en")).toBe("Sat 12 Dec, 18:00");
    expect(formatEventStart(iso, "America/New_York", "en")).toBe("Sat 12 Dec, 11:00");
  });

  it("formats in French", () => {
    expect(formatEventStart(iso, "Africa/Kigali", "fr")).toBe("sam. 12 déc., 18:00");
  });

  it("builds the date badge", () => {
    expect(dateBadge(iso, "Africa/Kigali", "en")).toEqual({ day: "12", month: "DEC" });
    expect(dateBadge(iso, "Africa/Kigali", "fr")).toEqual({ day: "12", month: "DÉC" });
  });

  it("computes the phase from time", () => {
    const now = new Date("2026-12-12T17:00:00Z");
    expect(eventPhase("2026-12-12T16:00:00Z", "2026-12-12T18:00:00Z", now)).toBe("ongoing");
    expect(eventPhase("2026-12-13T16:00:00Z", "2026-12-13T18:00:00Z", now)).toBe("upcoming");
    expect(eventPhase("2026-12-11T16:00:00Z", "2026-12-11T18:00:00Z", now)).toBe("past");
  });
});
