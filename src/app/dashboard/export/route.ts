import { NextResponse, type NextRequest } from "next/server";
import { TZDate } from "@date-fns/tz";
import { endOfDay, startOfDay } from "date-fns";
import { eventQuestions, registrationRows, summarize } from "@/features/exports/data";
import { buildCsv, buildWorkbook, type Sheet } from "@/features/exports/files";
import { exportLabels, fileName, fileResponse, registrationSheet } from "@/features/exports/sheets";
import { logAudit } from "@/lib/audit";
import { getAdminContext } from "@/lib/org/context";
import { createClient } from "@/lib/supabase/server";

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_EVENTS = 100;

/**
 * Org-wide export (admins): every event starting in [from, to] (dates in the
 * org's timezone). mode=sheets: an overview sheet + one sheet per event;
 * mode=combined: one sheet with an "Event" column. CSV is always combined.
 */
export async function GET(request: NextRequest) {
  const ctx = await getAdminContext();
  if (!ctx) return new NextResponse("Forbidden", { status: 403 });

  const sp = request.nextUrl.searchParams;
  const from = sp.get("from") ?? "";
  const to = sp.get("to") ?? "";
  if (!DATE.test(from) || !DATE.test(to) || from > to) return new NextResponse("Invalid date range", { status: 400 });
  const format = sp.get("format") === "csv" ? "csv" : "xlsx";
  const mode = format === "csv" || sp.get("mode") === "combined" ? "combined" : "sheets";

  const tz = ctx.org.timezone;
  const day = (s: string) => {
    const [y, m, d] = s.split("-").map(Number);
    return new TZDate(y, m - 1, d, tz);
  };
  const start = new Date(startOfDay(day(from)).getTime()).toISOString();
  const end = new Date(endOfDay(day(to)).getTime()).toISOString();

  const supabase = await createClient();
  const { data: events } = await supabase
    .from("events")
    .select("id, slug, title, starts_at, ends_at, timezone, capacity, venue, address, location_type, status, group:groups(name)")
    .eq("org_id", ctx.org.id)
    .gte("starts_at", start)
    .lte("starts_at", end)
    .neq("status", "draft")
    .order("starts_at")
    .limit(MAX_EVENTS);

  const L = await exportLabels();
  const perEvent = await Promise.all(
    (events ?? []).map(async (e) => {
      const [questions, rows] = await Promise.all([eventQuestions(e.id), registrationRows(e.id)]);
      return { e, questions, rows, summary: summarize(e, e.group?.name ?? null, rows, L.t("online")) };
    }),
  );

  await logAudit({
    orgId: ctx.org.id,
    actorId: ctx.user.id,
    action: "export.org",
    entityType: "organizations",
    entityId: ctx.org.id,
    metadata: { from, to, mode, format, events: perEvent.length },
  });

  const name = fileName(ctx.org.slug, `events-${from}-to-${to}`, format);

  // Combined: one table, custom answers are not included (questions differ per event)
  const combined: Sheet = {
    name: L.t("sheets.allRegistrations"),
    timeZone: tz,
    columns: [],
    rows: [],
  };
  for (const { e, rows } of perEvent) {
    const s = registrationSheet("", e.timezone, [], rows, L, { eventTitle: e.title });
    combined.columns = s.columns;
    combined.rows.push(...s.rows);
  }
  if (!combined.columns.length) combined.columns = registrationSheet("", tz, [], [], L, { eventTitle: "" }).columns;

  if (format === "csv") return fileResponse(buildCsv(combined), name, "csv");

  const overview: Sheet = {
    name: L.t("sheets.overview"),
    timeZone: tz,
    columns: [
      { key: "event", header: L.t("cols.event") },
      { key: "group", header: L.t("summary.group") },
      { key: "date", header: L.t("summary.date"), type: "datetime" },
      { key: "status", header: L.t("cols.status") },
      { key: "capacity", header: L.t("summary.capacity"), type: "number" },
      { key: "confirmed", header: L.t("summary.confirmed"), type: "number" },
      { key: "waitlisted", header: L.t("summary.waitlisted"), type: "number" },
      { key: "checkedIn", header: L.t("summary.checkedIn"), type: "number" },
      { key: "rate", header: L.t("summary.attendanceRate"), type: "percent" },
    ],
    rows: perEvent.map(({ e, summary }) => ({
      event: e.title,
      group: summary.group,
      date: e.starts_at,
      status: L.tes(e.status),
      capacity: summary.capacity,
      confirmed: summary.confirmed,
      waitlisted: summary.waitlisted,
      checkedIn: summary.checkedIn,
      rate: summary.confirmed ? summary.checkedIn / summary.confirmed : null,
    })),
  };

  const sheets: Sheet[] =
    mode === "combined"
      ? [overview, combined]
      : [overview, ...perEvent.map(({ e, questions, rows }) => registrationSheet(e.title, e.timezone, questions, rows, L))];

  const xlsx = await buildWorkbook({ sheets, brandColor: ctx.org.primary_color, creator: ctx.org.name });
  return fileResponse(xlsx, name, "xlsx");
}
