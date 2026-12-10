import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { getManagedEvent } from "@/features/events/access";
import { attendanceRows } from "@/features/exports/data";
import { requireStaff } from "@/lib/org/context";
import { EventTabs } from "../event-tabs";
import { AttendanceTable } from "./attendance-table";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("eventTabs");
  return { title: t("attendance") };
}

export default async function AttendancePage({ params }: PageProps<"/dashboard/events/[id]/attendance">) {
  const { id } = await params;
  await requireStaff(`/dashboard/events/${id}/attendance`);
  const managed = await getManagedEvent(id);
  if (!managed) notFound();
  const { event } = managed;
  const rows = await attendanceRows(id);
  const t = await getTranslations("tables");
  const rate = event.confirmed_count ? Math.round((rows.length / event.confirmed_count) * 100) : null;

  return (
    <>
      <h1 className="mb-1 truncate text-2xl font-bold tracking-tight">{event.title}</h1>
      <EventTabs eventId={id} active="attendance" counts={{ registrations: event.confirmed_count + event.waitlist_count, attendance: rows.length }} />
      <p className="mb-4 text-sm text-muted-foreground">
        {t("attendanceSummary", { checkedIn: rows.length, confirmed: event.confirmed_count })}
        {rate !== null ? ` · ${t("rate", { rate })}` : ""}
      </p>
      <AttendanceTable eventId={id} timezone={event.timezone} rows={rows} />
    </>
  );
}
