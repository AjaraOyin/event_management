import type { Metadata } from "next";
import Link from "next/link";
import { CalendarPlus, CalendarX2, Users } from "lucide-react";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/dashboard/page-header";
import { EmptyState } from "@/components/empty-state";
import { StatusBadge } from "@/components/events/status-badge";
import { Button } from "@/components/ui/button";
import { dateBadge, formatEventStart, timeZoneLabel } from "@/lib/dates";
import { managedEventsFilter, resolveManagedScope } from "@/lib/events/managed";
import { requireStaff } from "@/lib/org/context";
import { createClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";
import { utcToWallTime } from "@/lib/datetime";
import { OrgExportDialog } from "./org-export-dialog";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("events");
  return { title: t("title") };
}

const TABS = ["upcoming", "ongoing", "past"] as const;
type Tab = (typeof TABS)[number];

/** Calendar date (YYYY-MM-DD) in `tz`, `offsetDays` away from the instant `iso`. */
function wallDate(iso: string, tz: string, offsetDays = 0) {
  const at = new Date(new Date(iso).getTime() + offsetDays * 86_400_000).toISOString();
  return utcToWallTime(at, tz).slice(0, 10);
}

export default async function EventsPage({ searchParams }: PageProps<"/dashboard/events">) {
  const ctx = await requireStaff("/dashboard/events");
  const sp = await searchParams;
  const tab: Tab = TABS.includes(sp.tab as Tab) ? (sp.tab as Tab) : "upcoming";
  const t = await getTranslations("events");
  const locale = await getLocale();
  const format = await getFormatter();
  const supabase = await createClient();

  // Published events are public, so filter explicitly to "events I manage"
  const managed = await managedEventsFilter(supabase, await resolveManagedScope(supabase, ctx.user.id, ctx.user.isPlatformAdmin));
  const now = new Date().toISOString();

  let q = supabase
    .from("events")
    .select(
      "id, title, slug, status, starts_at, ends_at, timezone, capacity, confirmed_count, waitlist_count, created_at, updated_at, group:groups(name, color), creator:profiles!events_created_by_fkey(full_name, email), editor:profiles!events_updated_by_fkey(full_name, email)",
    )
    .eq("org_id", ctx.org.id);
  if (managed) q = q.or(managed);
  if (tab === "upcoming") q = q.gt("starts_at", now).order("starts_at");
  else if (tab === "ongoing") q = q.lte("starts_at", now).gte("ends_at", now).order("starts_at");
  else q = q.lt("ends_at", now).order("starts_at", { ascending: false });
  const { data: events } = await q.limit(100);

  const who = (p: { full_name: string | null; email: string } | null) => (p ? p.full_name || p.email.split("@")[0] : t("someone"));

  return (
    <>
      <PageHeader
        title={t("title")}
        description={ctx.role === "admin" ? t("descriptionAdmin") : t("descriptionModerator")}
        actions={
          <>
            {ctx.role === "admin" ? (
              <OrgExportDialog defaultFrom={wallDate(now, ctx.org.timezone, -30)} defaultTo={wallDate(now, ctx.org.timezone)} />
            ) : null}
            <Button asChild><Link href="/dashboard/events/new"><CalendarPlus className="size-4" /> {t("new")}</Link></Button>
          </>
        }
      />

      <nav className="mb-6 inline-flex rounded-xl bg-muted p-1" aria-label={t("tabsLabel")}>
        {TABS.map((tb) => (
          <Link
            key={tb}
            href={`/dashboard/events?tab=${tb}`}
            aria-current={tab === tb ? "page" : undefined}
            className={cn("rounded-lg px-3.5 py-1.5 text-sm font-medium text-muted-foreground transition", tab === tb && "bg-background text-foreground shadow-xs")}
          >
            {t(`tabs.${tb}`)}
          </Link>
        ))}
      </nav>

      {events && events.length > 0 ? (
        <ul className="space-y-3">
          {events.map((e) => {
            const badge = dateBadge(e.starts_at, e.timezone, locale);
            return (
              <li key={e.id}>
                <Link
                  href={`/dashboard/events/${e.id}`}
                  className="group flex gap-4 rounded-2xl border bg-card p-4 shadow-xs transition hover:-translate-y-0.5 hover:shadow-md focus-visible:outline-2 focus-visible:outline-offset-2"
                >
                  <div className="flex w-14 shrink-0 flex-col items-center justify-center rounded-xl bg-primary/10 py-2 text-primary">
                    <span className="text-2xl leading-none font-bold">{badge.day}</span>
                    <span className="text-[11px] font-semibold tracking-wide">{badge.month}</span>
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      {e.group ? (
                        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                          <span className="size-2 rounded-full" style={{ backgroundColor: e.group.color ?? "var(--primary)" }} aria-hidden="true" />
                          {e.group.name}
                        </span>
                      ) : null}
                      <StatusBadge status={e.status} />
                    </div>
                    <h2 className="mt-1 truncate font-semibold group-hover:underline">{e.title}</h2>
                    <p className="text-sm text-muted-foreground">
                      {formatEventStart(e.starts_at, e.timezone, locale)} {timeZoneLabel(e.timezone, new Date(e.starts_at), locale)}
                    </p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {t("createdBy", { name: who(e.creator), when: format.relativeTime(new Date(e.created_at)) })}
                      {e.updated_at !== e.created_at && e.editor ? ` · ${t("editedBy", { name: who(e.editor), when: format.relativeTime(new Date(e.updated_at)) })}` : ""}
                    </p>
                  </div>
                  <div className="hidden shrink-0 flex-col items-end justify-center text-sm sm:flex">
                    <span className="flex items-center gap-1.5 font-semibold tabular-nums">
                      <Users className="size-4 text-muted-foreground" />
                      {e.confirmed_count}{e.capacity ? ` / ${e.capacity}` : ""}
                    </span>
                    {e.waitlist_count > 0 ? <span className="text-xs text-muted-foreground">{t("waitlisted", { count: e.waitlist_count })}</span> : null}
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      ) : (
        <EmptyState
          icon={CalendarX2}
          title={t(`empty.${tab}.title`)}
          body={t(`empty.${tab}.body`)}
          action={tab !== "past" ? <Button asChild><Link href="/dashboard/events/new"><CalendarPlus className="size-4" /> {t("new")}</Link></Button> : undefined}
        />
      )}
    </>
  );
}
