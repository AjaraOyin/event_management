import type { Metadata } from "next";
import { serverEnv } from "@/lib/env.server";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/dashboard/page-header";
import { eventGroupsFor, getManagedEvent } from "@/features/events/access";
import { eventToFormValues } from "@/features/events/form-defaults";
import { requireStaff } from "@/lib/org/context";
import { createClient } from "@/lib/supabase/server";
import { EventForm } from "../../event-form";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("eventForm");
  return { title: t("editTitle") };
}

export default async function EditEventPage({ params }: PageProps<"/dashboard/events/[id]/edit">) {
  const { id } = await params;
  await requireStaff(`/dashboard/events/${id}/edit`);
  const managed = await getManagedEvent(id);
  if (!managed) notFound();
  const { ctx, event } = managed;
  const t = await getTranslations("eventForm");

  const supabase = await createClient();
  const [{ data: questions }, groups] = await Promise.all([
    supabase.from("event_questions").select("id, label, help_text, type, options, required").eq("event_id", id).order("position"),
    eventGroupsFor(ctx),
  ]);
  // keep the event's current group selectable even if it was archived since
  if (event.group && !groups.some((g) => g.id === event.group!.id)) groups.push({ id: event.group.id, name: event.group.name });

  return (
    <>
      <PageHeader title={t("editTitle")} description={event.title} />
      <EventForm
        aiEnabled={Boolean(serverEnv().GEMINI_API_KEY)}
        mode="edit"
        eventId={id}
        orgId={ctx.org.id}
        groups={groups}
        timeZones={Intl.supportedValuesOf("timeZone")}
        defaults={eventToFormValues(event, questions ?? [])}
        hasRegistrants={event.confirmed_count + event.waitlist_count > 0}
        requiresApproval={false}
      />
    </>
  );
}
