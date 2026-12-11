"use client";

import { useMemo, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { ColumnDef } from "@tanstack/react-table";
import { useLocale, useTranslations } from "next-intl";
import { MailCheck, MoreHorizontal, XCircle } from "lucide-react";
import { toast } from "sonner";
import { DataTable } from "@/components/tables/data-table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { staffCancelRegistration, staffResendTicket } from "@/features/registration/staff-actions";
import { formatEventStart } from "@/lib/dates";
import type { QuestionCol, RegistrationRow } from "@/features/exports/data";
import { ExportMenu } from "../export-menu";

const STATUS_STYLE: Record<string, string> = {
  confirmed: "bg-emerald-100 text-emerald-900 dark:bg-emerald-500/15 dark:text-emerald-300",
  waitlisted: "bg-amber-100 text-amber-900 dark:bg-amber-500/15 dark:text-amber-300",
  pending_verification: "bg-sky-100 text-sky-900 dark:bg-sky-500/15 dark:text-sky-300",
  cancelled: "bg-muted text-muted-foreground",
};

function answerText(v: unknown, yes: string, no: string) {
  if (v === undefined || v === null || v === "") return "";
  if (Array.isArray(v)) return v.join("; ");
  if (typeof v === "boolean") return v ? yes : no;
  return String(v);
}

export function RegistrationsTable({ eventId, timezone, rows, questions }: { eventId: string; timezone: string; rows: RegistrationRow[]; questions: QuestionCol[] }) {
  const t = useTranslations("tables");
  const ts = useTranslations("registrationStatus");
  const te = useTranslations("errors");
  const locale = useLocale();
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  const columns = useMemo<ColumnDef<RegistrationRow, unknown>[]>(() => {
    const when = (iso: string | null) => (iso ? formatEventStart(iso, timezone, locale) : "");
    return [
      { accessorKey: "name", header: t("cols.name"), meta: { label: t("cols.name") }, enableHiding: false, cell: ({ row }) => <span className="font-medium">{row.original.name}</span> },
      { accessorKey: "email", header: t("cols.email"), meta: { label: t("cols.email") } },
      {
        accessorKey: "status",
        header: t("cols.status"),
        meta: { label: t("cols.status"), nowrap: true },
        filterFn: "equalsString",
        cell: ({ row }) => <Badge variant="outline" className={`border-transparent ${STATUS_STYLE[row.original.status]}`}>{ts(row.original.status)}</Badge>,
      },
      { accessorKey: "createdAt", header: t("cols.registeredAt"), meta: { label: t("cols.registeredAt"), nowrap: true }, cell: ({ row }) => when(row.original.createdAt) },
      {
        accessorKey: "checkedInAt",
        header: t("cols.checkedIn"),
        meta: { label: t("cols.checkedIn"), nowrap: true },
        cell: ({ row }) => (row.original.checkedInAt ? <span className="text-emerald-700 dark:text-emerald-400">✓ {when(row.original.checkedInAt)}</span> : ""),
      },
      { id: "walkIn", accessorFn: (r) => (r.isWalkIn ? t("yes") : ""), header: t("cols.walkIn"), meta: { label: t("cols.walkIn") } },
      ...questions.map<ColumnDef<RegistrationRow, unknown>>((q) => ({
        id: `q_${q.id}`,
        accessorFn: (r) => answerText(r.answers[q.id], t("yes"), t("no")),
        header: q.label,
        meta: { label: q.label },
        cell: ({ getValue }) => <span className="line-clamp-3 max-w-64">{getValue() as string}</span>,
      })),
      {
        id: "actions",
        header: () => <span className="sr-only">{t("actions")}</span>,
        enableHiding: false,
        enableSorting: false,
        cell: ({ row }) => {
          const r = row.original;
          if (r.status === "cancelled") return null;
          return (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon" aria-label={t("actionsFor", { name: r.name })} disabled={pending}><MoreHorizontal className="size-4" /></Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                {r.status === "confirmed" || r.status === "waitlisted" ? (
                  <DropdownMenuItem
                    onSelect={() =>
                      startTransition(async () => {
                        const res = await staffResendTicket(eventId, r.id);
                        if (res.ok) toast.success(t("resent", { email: r.email }));
                        else toast.error(te(res.error));
                      })
                    }
                  >
                    <MailCheck className="size-4" /> {t("resendTicket")}
                  </DropdownMenuItem>
                ) : null}
                <DropdownMenuItem
                  variant="destructive"
                  onSelect={() => {
                    if (!window.confirm(t("confirmCancel", { name: r.name }))) return;
                    startTransition(async () => {
                      const res = await staffCancelRegistration(eventId, r.id);
                      if (!res.ok) return void toast.error(te(res.error));
                      toast.success(res.data.promoted ? t("cancelledPromoted") : t("cancelled"));
                      router.refresh();
                    });
                  }}
                >
                  <XCircle className="size-4" /> {t("cancelRegistration")}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          );
        },
      },
    ];
  }, [questions, timezone, locale, t, ts, te, eventId, pending, router]);

  return (
    <DataTable
      columns={columns}
      data={rows}
      emptyMessage={t("emptyRegistrations")}
      label={t("registrationsLabel")}
      statusFilter={{
        column: "status",
        options: (["confirmed", "waitlisted", "pending_verification", "cancelled"] as const).map((s) => ({ value: s, label: ts(s) })),
      }}
      initialHidden={{ walkIn: false }}
      toolbar={<ExportMenu eventId={eventId} type="registrations" />}
    />
  );
}
