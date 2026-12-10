import "server-only";
import { getLocale, getTranslations } from "next-intl/server";
import { formatEventStart, timeZoneLabel } from "@/lib/dates";
import type { Col, Row, Sheet, SummaryItem } from "./files";
import { attendanceRate, formatAnswer, type AttendanceRow, type EventSummary, type QuestionCol, type RegistrationRow } from "./data";

export async function exportLabels() {
  const t = await getTranslations("exports");
  const ts = await getTranslations("registrationStatus");
  const tm = await getTranslations("checkin.methods");
  const tes = await getTranslations("eventStatus");
  const locale = await getLocale();
  return { t, ts, tm, tes, locale };
}

type Labels = Awaited<ReturnType<typeof exportLabels>>;

export function registrationSheet(name: string, timeZone: string, questions: QuestionCol[], rows: RegistrationRow[], L: Labels, extra?: { eventTitle?: string }): Sheet {
  const tz = timeZoneLabel(timeZone, new Date(), L.locale);
  const yesNo = { yes: L.t("yes"), no: L.t("no") };
  const columns: Col[] = [
    ...(extra?.eventTitle !== undefined ? [{ key: "event", header: L.t("cols.event") }] : []),
    { key: "name", header: L.t("cols.name") },
    { key: "email", header: L.t("cols.email") },
    { key: "status", header: L.t("cols.status") },
    { key: "registeredAt", header: L.t("cols.registeredAt", { tz }), type: "datetime" },
    { key: "checkedInAt", header: L.t("cols.checkedInAt", { tz }), type: "datetime" },
    { key: "walkIn", header: L.t("cols.walkIn") },
    { key: "language", header: L.t("cols.language") },
    ...questions.map((q) => ({ key: `q_${q.id}`, header: q.label, type: q.type === "number" ? ("number" as const) : ("text" as const) })),
  ];
  const data: Row[] = rows.map((r) => ({
    event: extra?.eventTitle,
    name: r.name,
    email: r.email,
    status: L.ts(r.status),
    registeredAt: r.createdAt,
    checkedInAt: r.checkedInAt,
    walkIn: r.isWalkIn ? yesNo.yes : "",
    language: r.locale.toUpperCase(),
    ...Object.fromEntries(
      questions.map((q) => {
        const v = r.answers[q.id];
        return [`q_${q.id}`, q.type === "number" && typeof v === "number" ? v : formatAnswer(v, yesNo)];
      }),
    ),
  }));
  return { name, columns, rows: data, timeZone };
}

export function attendanceSheet(name: string, timeZone: string, rows: AttendanceRow[], L: Labels): Sheet {
  const tz = timeZoneLabel(timeZone, new Date(), L.locale);
  return {
    name,
    timeZone,
    columns: [
      { key: "name", header: L.t("cols.name") },
      { key: "email", header: L.t("cols.email") },
      { key: "checkedInAt", header: L.t("cols.checkedInAt", { tz }), type: "datetime" },
      { key: "method", header: L.t("cols.method") },
      { key: "by", header: L.t("cols.checkedInBy") },
      { key: "walkIn", header: L.t("cols.walkIn") },
    ],
    rows: rows.map((r) => ({
      name: r.name,
      email: r.email,
      checkedInAt: r.checkedInAt,
      method: L.tm(r.method as "ticket"),
      by: r.checkedInBy ?? (r.method === "venue" ? L.t("self") : ""),
      walkIn: r.isWalkIn ? L.t("yes") : "",
    })),
  };
}

export function summaryItems(s: EventSummary, L: Labels, exportedBy: string): SummaryItem[] {
  const rate = attendanceRate(s);
  return [
    { label: L.t("summary.event"), value: s.title },
    { label: L.t("summary.group"), value: s.group },
    { label: L.t("summary.date"), value: `${formatEventStart(s.startsAt, s.timezone, L.locale)} – ${formatEventStart(s.endsAt, s.timezone, L.locale)} (${timeZoneLabel(s.timezone, new Date(s.startsAt), L.locale)})` },
    { label: L.t("summary.place"), value: s.place || "—" },
    { label: L.t("summary.capacity"), value: s.capacity ?? L.t("summary.unlimited") },
    { label: L.t("summary.confirmed"), value: s.confirmed },
    { label: L.t("summary.waitlisted"), value: s.waitlisted },
    { label: L.t("summary.pending"), value: s.pending },
    { label: L.t("summary.cancelled"), value: s.cancelled },
    { label: L.t("summary.checkedIn"), value: s.checkedIn },
    { label: L.t("summary.walkIns"), value: s.walkIns },
    { label: L.t("summary.noShows"), value: Math.max(s.confirmed - s.checkedIn, 0) },
    { label: L.t("summary.attendanceRate"), value: rate, type: "percent" },
    { label: L.t("summary.exportedAt"), value: new Date().toISOString().replace("T", " ").slice(0, 16) + " UTC" },
    { label: L.t("summary.exportedBy"), value: exportedBy },
  ];
}

/** Safe ASCII file name: "chess-night-registrations-2026-12-10.xlsx" */
export function fileName(slug: string, kind: string, ext: "xlsx" | "csv") {
  const day = new Date().toISOString().slice(0, 10);
  return `${slug.replace(/[^a-z0-9-]/gi, "").slice(0, 60)}-${kind}-${day}.${ext}`;
}

export function fileResponse(body: Buffer | string, name: string, ext: "xlsx" | "csv") {
  const type = ext === "xlsx" ? "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" : "text/csv; charset=utf-8";
  return new Response(typeof body === "string" ? body : new Uint8Array(body), {
    headers: {
      "Content-Type": type,
      "Content-Disposition": `attachment; filename="${name}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
