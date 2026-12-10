import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { getManagedEvent } from "@/features/events/access";
import { eventQuestions, registrationRows } from "@/features/exports/data";
import { requireStaff } from "@/lib/org/context";
import { EventTabs } from "../event-tabs";
import { RegistrationsTable } from "./registrations-table";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("eventTabs");
  return { title: t("registrations") };
}

export default async function RegistrationsPage({ params }: PageProps<"/dashboard/events/[id]/registrations">) {
  const { id } = await params;
  await requireStaff(`/dashboard/events/${id}/registrations`);
  const managed = await getManagedEvent(id);
  if (!managed) notFound();
  const { event } = managed;
  const [rows, questions] = await Promise.all([registrationRows(id), eventQuestions(id)]);

  return (
    <>
      <h1 className="mb-1 truncate text-2xl font-bold tracking-tight">{event.title}</h1>
      <EventTabs eventId={id} active="registrations" counts={{ registrations: rows.length, attendance: rows.filter((r) => r.checkedInAt).length }} />
      <RegistrationsTable eventId={id} timezone={event.timezone} rows={rows} questions={questions} />
    </>
  );
}
