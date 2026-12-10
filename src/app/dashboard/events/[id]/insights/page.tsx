import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Star } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { ChartCard, StatTile } from "@/components/charts/chart-card";
import { ColumnChart, RowChart, TrendChart } from "@/components/charts/charts";
import { checkinHistogram, percent, registrationTimeline, timelineEnd, type EventAnalytics } from "@/features/analytics/shape";
import { getManagedEvent } from "@/features/events/access";
import { eventPhase, formatEventStart } from "@/lib/dates";
import { requireStaff } from "@/lib/org/context";
import { createClient } from "@/lib/supabase/server";
import { EventTabs } from "../event-tabs";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("eventTabs");
  return { title: t("insights") };
}

export default async function InsightsPage({ params }: PageProps<"/dashboard/events/[id]/insights">) {
  const { id } = await params;
  await requireStaff(`/dashboard/events/${id}/insights`);
  const managed = await getManagedEvent(id);
  if (!managed) notFound();
  const { event } = managed;

  const supabase = await createClient();
  const [{ data: raw, error }, { data: comments }] = await Promise.all([
    supabase.rpc("event_analytics", { p_event: id }),
    supabase.from("feedback").select("id, rating, comment, created_at").eq("event_id", id).not("comment", "is", null).order("created_at", { ascending: false }).limit(100),
  ]);
  if (error || !raw) throw new Error(error?.message ?? "analytics unavailable");
  const a = raw as unknown as EventAnalytics;

  const t = await getTranslations("insights");
  const locale = await getLocale();
  const nf = new Intl.NumberFormat(locale);
  const now = new Date();
  const phase = eventPhase(event.starts_at, event.ends_at, now);
  const { confirmed, checked_in, waitlisted, cancelled, walk_ins } = a.totals;
  const attendance = phase === "upcoming" ? null : percent(checked_in, confirmed);
  const noShow = phase === "past" && attendance !== null ? 100 - attendance : null;

  const dayFmt = new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", timeZone: "UTC" });
  const timeline = registrationTimeline(a.daily, timelineEnd(event.starts_at, event.timezone, now)).map((d) => ({
    label: dayFmt.format(new Date(`${d.day}T00:00:00Z`)),
    value: d.total,
    hint: `${dayFmt.format(new Date(`${d.day}T00:00:00Z`))} · ${t("dayDetail", { added: d.added, cancelled: d.cancelled })}`,
  }));
  const histogram = checkinHistogram(a.checkins, event.starts_at, event.timezone).map((b) => ({ label: b.label, value: b.count, hint: `${b.label}–${b.until}` }));
  const methods = (["ticket", "venue", "manual"] as const).filter((m) => a.methods[m]).map((m) => t("method", { method: m, n: a.methods[m] ?? 0 }));
  const ratingRows = [5, 4, 3, 2, 1].map((n) => ({ label: `${n} ★`, value: a.feedback.distribution[n - 1] ?? 0, hint: t("stars", { n }) }));
  const showTable = t("showData");

  return (
    <>
      <h1 className="mb-1 truncate text-2xl font-bold tracking-tight">{event.title}</h1>
      <EventTabs eventId={id} active="insights" counts={{ registrations: event.confirmed_count + event.waitlist_count, attendance: event.checked_in_count }} />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <StatTile label={t("registered")} value={nf.format(confirmed)} sub={waitlisted ? t("waitlisted", { n: waitlisted }) : undefined} />
        <StatTile label={t("checkedIn")} value={nf.format(checked_in)} sub={walk_ins ? t("walkIns", { n: walk_ins }) : undefined} />
        <StatTile label={t("attendanceRate")} value={attendance === null ? "—" : `${attendance}%`} sub={attendance === null ? t("afterStart") : undefined} />
        <StatTile label={t("noShowRate")} value={noShow === null ? "—" : `${noShow}%`} sub={noShow === null ? t("afterEnd") : t("cancelledSub", { n: cancelled })} />
        <StatTile label={t("rating")} value={a.feedback.average === null ? "—" : `${nf.format(Number(a.feedback.average))} / 5`} sub={t("responses", { n: a.feedback.count })} />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <ChartCard
          title={t("timelineTitle")}
          description={t("timelineDescription")}
          empty={!timeline.length}
          emptyText={t("noRegistrations")}
          table={{ caption: t("timelineTitle"), showLabel: showTable, head: [t("colDay"), t("colAdded"), t("colCancelled"), t("colTotal")],
            rows: registrationTimeline(a.daily, timelineEnd(event.starts_at, event.timezone, now)).filter((d) => d.added || d.cancelled).map((d) => [dayFmt.format(new Date(`${d.day}T00:00:00Z`)), d.added, d.cancelled, d.total]) }}
        >
          <TrendChart data={timeline} valueName={t("registeredUnit")} locale={locale} ariaLabel={t("timelineTitle")} />
        </ChartCard>

        <ChartCard
          title={t("checkinTitle")}
          description={methods.length ? methods.join(" · ") : t("checkinDescription", { start: formatEventStart(event.starts_at, event.timezone, locale) })}
          empty={!histogram.length}
          emptyText={t("noCheckins")}
          table={{ caption: t("checkinTitle"), showLabel: showTable, head: [t("colTime"), t("colCheckins")], rows: histogram.map((b) => [b.hint, b.value]) }}
        >
          <ColumnChart data={histogram} valueName={t("checkinsUnit")} locale={locale} ariaLabel={t("checkinTitle")} />
        </ChartCard>
      </div>

      <h2 className="mt-10 text-xl font-bold tracking-tight">{t("feedbackTitle")}</h2>
      <p className="mt-1 text-sm text-muted-foreground">{t("feedbackDescription")}</p>
      <div className="mt-4 grid items-start gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <ChartCard
          title={t("distributionTitle")}
          empty={!a.feedback.count}
          emptyText={phase === "past" ? t("noFeedbackYet") : t("feedbackLater")}
          table={{ caption: t("distributionTitle"), showLabel: showTable, head: [t("colRating"), t("colResponses")], rows: ratingRows.map((r) => [r.label, r.value]) }}
        >
          <RowChart data={ratingRows} valueName={t("responsesUnit")} locale={locale} ariaLabel={t("distributionTitle")} />
        </ChartCard>

        <section className="rounded-xl border bg-card p-4 sm:p-5">
          <h3 className="font-semibold">{t("commentsTitle", { n: comments?.length ?? 0 })}</h3>
          {comments?.length ? (
            <ul className="mt-3 max-h-[28rem] space-y-3 overflow-y-auto pr-1">
              {comments.map((c) => (
                <li key={c.id} className="rounded-lg bg-muted/50 p-3">
                  <div className="flex items-center gap-2 text-xs text-muted-foreground">
                    <span className="inline-flex items-center gap-0.5 font-medium text-foreground" aria-label={t("stars", { n: c.rating })}>
                      {c.rating} <Star className="size-3.5 fill-amber-400 text-amber-400" />
                    </span>
                    <span>·</span>
                    <time dateTime={c.created_at}>{formatEventStart(c.created_at, event.timezone, locale)}</time>
                  </div>
                  <p className="mt-1 text-sm whitespace-pre-line break-words">{c.comment}</p>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-3 text-sm text-muted-foreground">{t("noComments")}</p>
          )}
        </section>
      </div>
    </>
  );
}
