import type { Metadata } from "next";
import Link from "next/link";
import Image from "next/image";
import { notFound } from "next/navigation";
import { CalendarClock, ClipboardList, ExternalLink, Globe2, Hourglass, MapPin, MonitorPlay, Pencil, ScanLine, Ticket, Users } from "lucide-react";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { StatusBadge } from "@/components/events/status-badge";
import { Button } from "@/components/ui/button";
import { canDelete, getManagedEvent } from "@/features/events/access";
import { formatEventStart, timeZoneLabel } from "@/lib/dates";
import { publicEnv } from "@/lib/env.public";
import { requireStaff } from "@/lib/org/context";
import { coverUrl } from "@/lib/storage";
import { createClient } from "@/lib/supabase/server";
import { Comoderators } from "./comoderators";
import { EventActions } from "./event-actions";
import { RegistrationQr } from "./registration-qr";
import { RecentRegistrations } from "./recent-registrations";
import { EventTabs } from "./event-tabs";

export async function generateMetadata({ params }: PageProps<"/dashboard/events/[id]">): Promise<Metadata> {
  const { id } = await params;
  const managed = await getManagedEvent(id);
  return { title: managed?.event.title ?? "Event" };
}

export default async function EventOverviewPage({ params }: PageProps<"/dashboard/events/[id]">) {
  const { id } = await params;
  await requireStaff(`/dashboard/events/${id}`);
  const managed = await getManagedEvent(id);
  if (!managed) notFound();
  const { ctx, event } = managed;
  const t = await getTranslations("eventPage");
  const tf = await getTranslations("eventForm");
  const locale = await getLocale();
  const format = await getFormatter();
  const supabase = await createClient();

  const [{ data: people }, { data: comods }, { data: staff }, { count: questionCount }] = await Promise.all([
    supabase.from("profiles").select("id, full_name, email").in("id", [event.created_by, event.updated_by, event.owner_id].filter(Boolean) as string[]),
    supabase.from("event_comoderators").select("user:profiles!event_comoderators_user_id_fkey(id, full_name, email)").eq("event_id", id),
    ctx.role === "admin" ? supabase.from("memberships").select("user:profiles!inner(id, full_name, email)").eq("org_id", ctx.org.id) : Promise.resolve({ data: [] }),
    supabase.from("event_questions").select("id", { count: "exact", head: true }).eq("event_id", id),
  ]);
  const name = (uid: string | null) => {
    const p = people?.find((x) => x.id === uid);
    return p ? p.full_name || p.email.split("@")[0] : t("someone");
  };

  const publicUrl = `${publicEnv.NEXT_PUBLIC_SITE_URL}/e/${event.slug}`;
  const tz = timeZoneLabel(event.timezone, new Date(event.starts_at), locale);
  const cover = coverUrl(event.cover_path);
  const place = event.location_type === "online" ? tf("location.online") : [event.venue, event.address].filter(Boolean).join(" · ");
  const isPast = new Date(event.ends_at) < new Date();

  const stats = [
    { label: t("stats.registered"), value: event.capacity ? `${event.confirmed_count} / ${event.capacity}` : String(event.confirmed_count), icon: Users },
    { label: t("stats.waitlist"), value: String(event.waitlist_count), icon: Hourglass },
    { label: t("stats.checkedIn"), value: String(event.checked_in_count), icon: ScanLine },
  ];

  return (
    <div className="space-y-6">
      {event.status === "pending_approval" ? (
        <div className="rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
          {ctx.role === "admin" ? t("pendingAdmin") : t("pendingModerator")}
        </div>
      ) : null}
      {event.status === "cancelled" ? (
        <div className="rounded-2xl border border-red-300 bg-red-50 p-4 text-sm text-red-900 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-200">
          {t("cancelledBanner")}{event.cancel_reason ? ` ${event.cancel_reason}` : ""}
        </div>
      ) : null}

      <header className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            {event.group ? <span>{event.group.name}</span> : null}
            <StatusBadge status={event.status} />
          </div>
          <h1 className="mt-1 text-2xl font-bold tracking-tight sm:text-3xl">{event.title}</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {t("createdBy", { name: name(event.created_by), when: format.dateTime(new Date(event.created_at), { dateStyle: "medium" }) })}
            {" · "}
            {t("editedBy", { name: name(event.updated_by), when: format.relativeTime(new Date(event.updated_at)) })}
            {event.owner_id !== event.created_by ? ` · ${t("ownedBy", { name: name(event.owner_id) })}` : ""}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {event.status === "published" && !isPast ? (
            <>
              <Button asChild><Link href={`/dashboard/events/${id}/check-in`}><ScanLine className="size-4" /> {t("checkIn")}</Link></Button>
              {event.checkin_method !== "ticket" ? (
                <Button asChild variant="outline"><Link href={`/dashboard/events/${id}/projector`}><MonitorPlay className="size-4" /> {t("projector")}</Link></Button>
              ) : null}
            </>
          ) : null}
          {event.status !== "cancelled" ? (
            <Button asChild variant="outline"><Link href={`/dashboard/events/${id}/edit`}><Pencil className="size-4" /> {t("edit")}</Link></Button>
          ) : null}
          {["published", "completed", "cancelled"].includes(event.status) ? (
            <Button asChild variant="outline"><Link href={`/e/${event.slug}`} target="_blank"><ExternalLink className="size-4" /> {t("viewPublic")}</Link></Button>
          ) : null}
          <EventActions
            eventId={id}
            status={event.status}
            isPast={isPast}
            isAdmin={ctx.role === "admin"}
            canDelete={canDelete(ctx, event)}
            requiresApproval={ctx.org.require_event_approval && ctx.role !== "admin"}
            hasRegistrations={event.confirmed_count + event.waitlist_count > 0}
          />
        </div>
      </header>

      <EventTabs eventId={id} active="overview" counts={{ registrations: event.confirmed_count + event.waitlist_count, attendance: event.checked_in_count }} />

      <section className="grid gap-4 sm:grid-cols-3" aria-label={t("statsLabel")}>
        {stats.map(({ label, value, icon: Icon }) => (
          <div key={label} className="rounded-2xl border bg-card p-5 shadow-xs">
            <div className="flex items-center justify-between text-sm text-muted-foreground">{label}<Icon className="size-4" aria-hidden="true" /></div>
            <div className="mt-2 text-3xl font-bold tabular-nums">{value}</div>
          </div>
        ))}
      </section>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="space-y-6">
          <section className="overflow-hidden rounded-2xl border bg-card shadow-xs" aria-labelledby="details-heading">
            {cover ? (
              <div className="relative aspect-[2/1] bg-muted">
                <Image src={cover} alt="" fill sizes="(max-width: 1024px) 100vw, 700px" className="object-cover" />
              </div>
            ) : null}
            <div className="space-y-3 p-5">
              <h2 id="details-heading" className="font-semibold">{t("details")}</h2>
              <p className="flex items-start gap-2.5 text-sm">
                <CalendarClock className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                <span>{formatEventStart(event.starts_at, event.timezone, locale)} → {formatEventStart(event.ends_at, event.timezone, locale)} <span className="text-muted-foreground">({tz})</span></span>
              </p>
              <p className="flex items-start gap-2.5 text-sm">
                {event.location_type === "online" ? <Globe2 className="mt-0.5 size-4 shrink-0 text-muted-foreground" /> : <MapPin className="mt-0.5 size-4 shrink-0 text-muted-foreground" />}
                <span>{place || "—"}{event.location_type === "hybrid" ? ` + ${tf("location.online")}` : ""}</span>
              </p>
              <p className="flex items-start gap-2.5 text-sm">
                <Ticket className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                <span>
                  {tf(`modes.${event.registration_mode}.title`)}
                  {event.registration_deadline ? ` · ${t("deadline", { when: formatEventStart(event.registration_deadline, event.timezone, locale) })}` : ""}
                </span>
              </p>
              <p className="flex items-start gap-2.5 text-sm">
                <ClipboardList className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                <span>{t("questionCount", { count: questionCount ?? 0 })} · {tf(`checkin.${event.checkin_method}`)}</span>
              </p>
            </div>
          </section>

          <RecentRegistrations eventId={id} />
        </div>

        <div className="space-y-6">
          {["published", "pending_approval", "draft"].includes(event.status) ? (
            <RegistrationQr url={publicUrl} slug={event.slug} isPublic={event.status === "published"} />
          ) : null}
          {ctx.role === "admin" ? (
            <Comoderators
              eventId={id}
              ownerId={event.owner_id}
              current={(comods ?? []).map((c) => ({ id: c.user.id, name: c.user.full_name || c.user.email }))}
              candidates={(staff ?? []).map((m) => ({ id: m.user.id, name: m.user.full_name || m.user.email }))}
            />
          ) : null}
        </div>
      </div>
    </div>
  );
}
