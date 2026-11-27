import { notFound } from "next/navigation";
import { CalendarDays, MapPin, Video } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { EmptyState } from "@/components/empty-state";
import { OrgAvatar } from "@/components/org-avatar";
import { Badge } from "@/components/ui/badge";
import { createClient } from "@/lib/supabase/server";
import { dateBadge, formatEventStart, timeZoneLabel } from "@/lib/dates";
import { brandStyle } from "@/lib/brand";

// Phase 1: simple list so seeded data is visible. Phase 4 replaces this with
// the full landing page (cards, cover images, filters, search).
export default async function OrgPage({ params }: PageProps<"/o/[org]">) {
  const { org: slug } = await params;
  const supabase = await createClient();
  const t = await getTranslations();
  const locale = await getLocale();

  const { data: org } = await supabase
    .from("organizations")
    .select("id, name, slug, logo_url, primary_color, timezone")
    .eq("slug", slug)
    .maybeSingle();
  if (!org) notFound();

  const [{ data: groups }, { data: events }] = await Promise.all([
    supabase.from("groups").select("id, name").eq("org_id", org.id).is("archived_at", null).order("name"),
    supabase
      .from("events")
      .select("id, title, slug, starts_at, timezone, location_type, venue, capacity, confirmed_count, group:groups(name)")
      .eq("org_id", org.id)
      .eq("status", "published")
      .gte("ends_at", new Date().toISOString())
      .order("starts_at")
      .limit(24),
  ]);

  return (
    <div className="mx-auto w-full max-w-6xl px-4 pb-20 sm:px-6" style={brandStyle(org.primary_color)}>
      <section className="flex items-center gap-4 py-10">
        <OrgAvatar name={org.name} logoUrl={org.logo_url} color={org.primary_color} className="size-14" />
        <div>
          <h1 className="text-3xl font-bold tracking-tight">{org.name}</h1>
          {groups && groups.length > 0 ? (
            <ul className="mt-2 flex flex-wrap gap-1.5" aria-label={t("org.groups")}>
              {groups.map((g) => (
                <li key={g.id}><Badge variant="secondary">{g.name}</Badge></li>
              ))}
            </ul>
          ) : null}
        </div>
      </section>

      <h2 className="mb-4 text-xl font-semibold">{t("org.upcoming")}</h2>
      {events && events.length > 0 ? (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {events.map((e) => {
            const badge = dateBadge(e.starts_at, e.timezone, locale);
            const spots = e.capacity ? Math.max(e.capacity - e.confirmed_count, 0) : null;
            return (
              <li key={e.id} className="flex gap-4 rounded-2xl border bg-card p-4 shadow-xs">
                <div className="flex w-14 shrink-0 flex-col items-center justify-center rounded-xl bg-primary/10 py-2 text-primary">
                  <span className="text-2xl leading-none font-bold">{badge.day}</span>
                  <span className="text-[11px] font-semibold tracking-wide">{badge.month}</span>
                </div>
                <div className="min-w-0 flex-1">
                  {e.group ? <p className="text-xs font-medium text-muted-foreground">{e.group.name}</p> : null}
                  <h3 className="truncate font-semibold">{e.title}</h3>
                  <p className="mt-1 flex items-center gap-1.5 text-sm text-muted-foreground">
                    <CalendarDays className="size-3.5" aria-hidden="true" />
                    {formatEventStart(e.starts_at, e.timezone, locale)} {timeZoneLabel(e.timezone)}
                  </p>
                  <p className="mt-0.5 flex items-center gap-1.5 text-sm text-muted-foreground">
                    {e.location_type === "online" ? (
                      <><Video className="size-3.5" aria-hidden="true" /> {t("event.online")}</>
                    ) : (
                      <><MapPin className="size-3.5" aria-hidden="true" /> {e.venue ?? t("event.inPerson")}</>
                    )}
                  </p>
                  {spots !== null ? (
                    <p className="mt-2 text-xs font-semibold text-primary">{t("event.spotsLeft", { count: spots })}</p>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        <EmptyState icon={CalendarDays} title={t("org.noEventsTitle")} body={t("org.noEventsBody")} />
      )}
    </div>
  );
}
