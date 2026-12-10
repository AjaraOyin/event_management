import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { getManagedEvent } from "@/features/events/access";
import { formatEventStart } from "@/lib/dates";
import { requireStaff } from "@/lib/org/context";
import { CheckInConsole } from "./check-in-console";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("checkin");
  return { title: t("title") };
}

/** Phone-first check-in screen for moderators and co-moderators. */
export default async function CheckInPage({ params }: PageProps<"/dashboard/events/[id]/check-in">) {
  const { id } = await params;
  await requireStaff(`/dashboard/events/${id}/check-in`);
  const managed = await getManagedEvent(id);
  if (!managed) notFound();
  const { event } = managed;
  const t = await getTranslations("checkin");
  const locale = await getLocale();

  const opens = new Date(new Date(event.starts_at).getTime() - event.checkin_opens_minutes * 60_000);
  const now = new Date();
  const windowNote =
    event.status === "completed"
      ? t("ended")
      : event.status !== "published"
      ? t("notPublished")
      : now < opens
        ? t("opensAt", { when: formatEventStart(opens.toISOString(), event.timezone, locale) })
        : now > new Date(event.ends_at)
          ? t("ended")
          : null;

  return (
    <CheckInConsole
      eventId={id}
      title={event.title}
      initialCounts={{ confirmed: event.confirmed_count, waitlist: event.waitlist_count, checkedIn: event.checked_in_count, capacity: event.capacity }}
      windowNote={windowNote}
      scanningEnabled={event.checkin_method !== "venue"}
    />
  );
}
