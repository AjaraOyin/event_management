import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { getManagedEvent } from "@/features/events/access";
import { requireStaff } from "@/lib/org/context";
import { Projector } from "./projector";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("projector");
  return { title: t("title") };
}

export default async function ProjectorPage({ params }: PageProps<"/dashboard/events/[id]/projector">) {
  const { id } = await params;
  await requireStaff(`/dashboard/events/${id}/projector`);
  const managed = await getManagedEvent(id);
  if (!managed) notFound();
  const { event, ctx } = managed;

  return (
    <Projector
      eventId={id}
      title={event.title}
      orgName={ctx.org.name}
      color={event.group?.color ?? ctx.org.primary_color}
      initialCounts={{ confirmed: event.confirmed_count, waitlist: event.waitlist_count, checkedIn: event.checked_in_count, capacity: event.capacity }}
    />
  );
}
