import { NextResponse, type NextRequest } from "next/server";
import { getManagedEvent } from "@/features/events/access";
import { attendanceRows, eventQuestions, registrationRows, summarize } from "@/features/exports/data";
import { buildCsv, buildWorkbook } from "@/features/exports/files";
import { attendanceSheet, exportLabels, fileName, fileResponse, registrationSheet, summaryItems } from "@/features/exports/sheets";
import { logAudit } from "@/lib/audit";
import { displayName } from "@/lib/auth/session";

/**
 * Per-event download: /dashboard/events/<id>/export?type=registrations|attendance&format=xlsx|csv
 * Managers of the event only (admin, owner, co-moderator). Every export is audited.
 */
export async function GET(request: NextRequest, { params }: RouteContext<"/dashboard/events/[id]/export">) {
  const { id } = await params;
  const managed = await getManagedEvent(id);
  if (!managed) return new NextResponse("Not found", { status: 404 });
  const { ctx, event } = managed;

  const type = request.nextUrl.searchParams.get("type") === "attendance" ? "attendance" : "registrations";
  const format = request.nextUrl.searchParams.get("format") === "csv" ? "csv" : "xlsx";
  const L = await exportLabels();

  const [questions, regs] = await Promise.all([eventQuestions(id), registrationRows(id)]);
  const sheet =
    type === "attendance"
      ? attendanceSheet(L.t("sheets.attendance"), event.timezone, await attendanceRows(id), L)
      : registrationSheet(L.t("sheets.registrations"), event.timezone, questions, regs, L);

  await logAudit({
    orgId: ctx.org.id,
    actorId: ctx.user.id,
    action: `export.${type}`,
    entityType: "events",
    entityId: id,
    metadata: { format, rows: sheet.rows.length },
  });

  const name = fileName(event.slug, type, format);
  if (format === "csv") return fileResponse(buildCsv(sheet), name, "csv");

  const summary = summarize(event, event.group?.name ?? null, regs, L.t("online"));
  const xlsx = await buildWorkbook({
    sheets: [sheet],
    summary: { title: event.title, sheetTitle: L.t("sheets.summary"), items: summaryItems(summary, L, displayName(ctx.user)) },
    brandColor: event.group?.color ?? ctx.org.primary_color,
    creator: ctx.org.name,
  });
  return fileResponse(xlsx, name, "xlsx");
}
