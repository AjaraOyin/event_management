"use client";

import { useMemo } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { useLocale, useTranslations } from "next-intl";
import { DataTable } from "@/components/tables/data-table";
import { Badge } from "@/components/ui/badge";
import { formatEventStart } from "@/lib/dates";
import type { AttendanceRow } from "@/features/exports/data";
import { ExportMenu } from "../export-menu";

export function AttendanceTable({ eventId, timezone, rows }: { eventId: string; timezone: string; rows: AttendanceRow[] }) {
  const t = useTranslations("tables");
  const tm = useTranslations("checkin.methods");
  const locale = useLocale();

  const columns = useMemo<ColumnDef<AttendanceRow, unknown>[]>(
    () => [
      { accessorKey: "name", header: t("cols.name"), meta: { label: t("cols.name") }, enableHiding: false, cell: ({ row }) => <span className="font-medium">{row.original.name}</span> },
      { accessorKey: "email", header: t("cols.email"), meta: { label: t("cols.email") } },
      {
        accessorKey: "checkedInAt",
        header: t("cols.checkedInAt"),
        meta: { label: t("cols.checkedInAt"), nowrap: true },
        cell: ({ row }) => formatEventStart(row.original.checkedInAt, timezone, locale),
      },
      {
        accessorKey: "method",
        header: t("cols.method"),
        meta: { label: t("cols.method") },
        filterFn: "equalsString",
        cell: ({ row }) => <Badge variant="secondary">{tm(row.original.method as "ticket")}</Badge>,
      },
      {
        id: "by",
        accessorFn: (r) => r.checkedInBy ?? (r.method === "venue" ? t("self") : ""),
        header: t("cols.checkedInBy"),
        meta: { label: t("cols.checkedInBy") },
      },
      { id: "walkIn", accessorFn: (r) => (r.isWalkIn ? t("yes") : ""), header: t("cols.walkIn"), meta: { label: t("cols.walkIn") } },
    ],
    [t, tm, timezone, locale],
  );

  return (
    <DataTable
      columns={columns}
      data={rows}
      emptyMessage={t("emptyAttendance")}
      label={t("attendanceLabel")}
      statusFilter={{ column: "method", options: (["ticket", "venue", "manual"] as const).map((m) => ({ value: m, label: tm(m) })) }}
      toolbar={<ExportMenu eventId={eventId} type="attendance" />}
    />
  );
}
