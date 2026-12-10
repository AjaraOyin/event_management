import { describe, expect, it, vi } from "vitest";
import ExcelJS from "exceljs";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));

const { buildCsv, buildWorkbook, safeCell, sheetName, wallClockDate, wallClockText } = await import("@/features/exports/files");
const { attendanceRate, formatAnswer, summarize } = await import("@/features/exports/data");

describe("sheetName", () => {
  it("strips forbidden characters and caps at 31", () => {
    const taken = new Set<string>();
    expect(sheetName("Q&A: [Paris]/Lyon?*", taken)).toBe("Q&A Paris Lyon");
    const long = sheetName("A".repeat(50), taken);
    expect(long).toHaveLength(31);
    expect(sheetName("   ", taken)).toBe("Sheet");
  });
  it("de-duplicates case-insensitively within 31 chars", () => {
    const taken = new Set<string>();
    expect(sheetName("Meetup", taken)).toBe("Meetup");
    expect(sheetName("meetup", taken)).toBe("meetup (2)");
    expect(sheetName("MEETUP", taken)).toBe("MEETUP (3)");
    const a = sheetName("B".repeat(40), taken);
    const b = sheetName("B".repeat(40), taken);
    expect(b).toHaveLength(31);
    expect(b.endsWith(" (2)")).toBe(true);
    expect(a).not.toBe(b);
  });
});

describe("wall-clock dates", () => {
  it("shows the event's local time, not UTC", () => {
    // 18:30 UTC in winter = 19:30 in Paris
    expect(wallClockText("2026-01-15T18:30:00Z", "Europe/Paris")).toBe("2026-01-15 19:30");
    expect(wallClockDate("2026-01-15T18:30:00Z", "Europe/Paris").toISOString()).toBe("2026-01-15T19:30:00.000Z");
    // summer time + date rollover
    expect(wallClockText("2026-07-01T22:30:00Z", "Europe/Paris")).toBe("2026-07-02 00:30");
  });
});

describe("safeCell", () => {
  it("neutralises formula-like text only", () => {
    expect(safeCell('=HYPERLINK("http://x")')).toBe(`'=HYPERLINK("http://x")`);
    expect(safeCell("+33 6 12")).toBe("'+33 6 12");
    expect(safeCell("-1")).toBe("'-1");
    expect(safeCell("@cmd")).toBe("'@cmd");
    expect(safeCell("Zoé")).toBe("Zoé");
    expect(safeCell("a=b")).toBe("a=b");
  });
});

const sheet = {
  name: "Registrations",
  timeZone: "Europe/Paris",
  columns: [
    { key: "name", header: "Name" },
    { key: "at", header: "Registered (Europe/Paris)", type: "datetime" as const },
    { key: "n", header: "Guests", type: "number" as const },
    { key: "rate", header: "Rate", type: "percent" as const },
  ],
  rows: [
    { name: "Zoé, \"the\" organiser", at: "2026-01-15T18:30:00Z", n: 2, rate: 0.5 },
    { name: "=1+1", at: null, n: 0, rate: null },
  ],
};

describe("buildCsv", () => {
  it("starts with a UTF-8 BOM, quotes properly and guards formulas", () => {
    const csv = buildCsv(sheet);
    expect(csv.charCodeAt(0)).toBe(0xfeff);
    const lines = csv.slice(1).split("\r\n");
    expect(lines[0]).toBe("Name,Registered (Europe/Paris),Guests,Rate");
    expect(lines[1]).toBe('"Zoé, ""the"" organiser",2026-01-15 19:30,2,50.0%');
    expect(lines[2]).toBe("'=1+1,,0,");
  });
});

describe("buildWorkbook", () => {
  it("round-trips data, local times and a summary sheet", async () => {
    const buf = await buildWorkbook({
      sheets: [sheet, { ...sheet, name: "registrations" }],
      summary: { title: "My event", sheetTitle: "Summary", items: [{ label: "Attendance rate", value: 0.75, type: "percent" }, { label: "Capacity", value: null }] },
      brandColor: "#0ea5e9",
    });
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buf as unknown as ArrayBuffer);
    expect(wb.worksheets.map((w) => w.name)).toEqual(["Registrations", "registrations (2)", "Summary"]);

    const ws = wb.worksheets[0];
    expect(ws.getRow(1).getCell(1).value).toBe("Name");
    expect((ws.getRow(1).getCell(1).fill as ExcelJS.FillPattern).fgColor?.argb).toBe("FF0EA5E9");
    expect(ws.views[0]).toMatchObject({ state: "frozen", ySplit: 1 });
    expect(ws.getRow(2).getCell(1).value).toBe('Zoé, "the" organiser');
    expect((ws.getRow(2).getCell(2).value as Date).toISOString()).toBe("2026-01-15T19:30:00.000Z");
    expect(ws.getRow(2).getCell(4).numFmt).toBe("0.0%");
    expect(ws.getRow(3).getCell(2).value).toBeNull();

    const summary = wb.getWorksheet("Summary")!;
    expect(summary.getRow(1).getCell(1).value).toBe("My event");
    expect(summary.getRow(3).getCell(2).value).toBe(0.75);
    expect(summary.getRow(4).getCell(2).value).toBe("—");
  });

  it("falls back to the default colour for invalid input", async () => {
    const buf = await buildWorkbook({ sheets: [sheet], brandColor: "red; x" });
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buf as unknown as ArrayBuffer);
    expect((wb.worksheets[0].getRow(1).getCell(1).fill as ExcelJS.FillPattern).fgColor?.argb).toBe("FF4F46E5");
  });
});

describe("answers & summary", () => {
  const yesNo = { yes: "Oui", no: "Non" };
  it("formats answers", () => {
    expect(formatAnswer(undefined, yesNo)).toBe("");
    expect(formatAnswer(["a", "b"], yesNo)).toBe("a; b");
    expect(formatAnswer(true, yesNo)).toBe("Oui");
    expect(formatAnswer(false, yesNo)).toBe("Non");
    expect(formatAnswer(3, yesNo)).toBe("3");
  });

  it("counts statuses and computes the attendance rate", () => {
    const base = { id: "r", name: "x", email: "x@example.com", answers: {}, createdAt: "2026-01-01T00:00:00Z", locale: "fr", isWalkIn: false, checkInMethod: null };
    type R = Parameters<typeof summarize>[2][number];
    const rows: R[] = [
      { ...base, status: "confirmed", checkedInAt: "2026-01-02T00:00:00Z", checkInMethod: "qr" },
      { ...base, status: "confirmed", checkedInAt: "2026-01-02T00:05:00Z", isWalkIn: true },
      { ...base, status: "confirmed", checkedInAt: null },
      { ...base, status: "waitlisted", checkedInAt: null },
      { ...base, status: "cancelled", checkedInAt: null },
    ];
    const e = { title: "T", starts_at: "a", ends_at: "b", timezone: "UTC", capacity: 10, venue: "Hall", address: "1 rue X", location_type: "in_person" };
    const s = summarize(e, null, rows, "Online");
    expect(s).toMatchObject({ confirmed: 3, waitlisted: 1, cancelled: 1, pending: 0, checkedIn: 2, walkIns: 1, place: "Hall, 1 rue X" });
    expect(summarize({ ...e, location_type: "online" }, null, rows, "Online").place).toBe("Online");
    expect(attendanceRate({ confirmed: 4, checkedIn: 3 })).toBe(0.75);
    expect(attendanceRate({ confirmed: 0, checkedIn: 0 })).toBeNull();
  });
});
