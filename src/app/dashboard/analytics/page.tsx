import type { Metadata } from "next";
import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { ChartCard, StatTile } from "@/components/charts/chart-card";
import { ColumnChart, RowChart } from "@/components/charts/charts";
import { AccessDenied } from "@/components/dashboard/access-denied";
import { PageHeader } from "@/components/dashboard/page-header";
import { monthLabel, parseRange, percent, RANGE_OPTIONS, rangeStart, type OrgAnalytics } from "@/features/analytics/shape";
import { formatEventStart } from "@/lib/dates";
import { getAdminContext, groupLabel, requireStaff } from "@/lib/org/context";
import { createClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("analytics");
  return { title: t("title") };
}

export default async function AnalyticsPage({ searchParams }: PageProps<"/dashboard/analytics">) {
  await requireStaff("/dashboard/analytics");
  const ctx = await getAdminContext();
  if (!ctx) return <AccessDenied />;

  const months = parseRange((await searchParams).months);
  const supabase = await createClient();
  const { data: raw, error } = await supabase.rpc("org_analytics", { p_org: ctx.org.id, p_from: rangeStart(months, ctx.org.timezone) });
  if (error || !raw) throw new Error(error?.message ?? "analytics unavailable");
  const a = raw as unknown as OrgAnalytics;

  const t = await getTranslations("analytics");
  const locale = await getLocale();
  const nf = new Intl.NumberFormat(locale);
  const groupsWord = groupLabel(ctx.org, locale);
  const groupWord = groupLabel(ctx.org, locale, false);
  const showTable = t("showData");

  const attendance = percent(a.totals.past_checked_in, a.totals.past_confirmed);
  const activeGroups = a.groups.filter((g) => g.events > 0).length;
  const liveGroups = a.groups.filter((g) => !g.archived).length;
  const monthly = (key: "events" | "registrations" | "checked_in") =>
    a.monthly.map((m) => ({ label: monthLabel(m.month, locale, false), value: m[key], hint: monthLabel(m.month, locale) }));
  const perGroup = a.groups.filter((g) => g.events > 0).slice(0, 12).map((g) => ({ label: g.name, value: g.events }));

  return (
    <>
      <PageHeader
        title={t("title")}
        description={t("description")}
        actions={
          <nav aria-label={t("rangeLabel")} className="inline-flex rounded-lg border p-0.5">
            {RANGE_OPTIONS.map((m) => (
              <Link
                key={m}
                href={`/dashboard/analytics?months=${m}`}
                aria-current={m === months ? "page" : undefined}
                className={cn("rounded-md px-3 py-1.5 text-sm font-medium text-muted-foreground hover:text-foreground", m === months && "bg-muted text-foreground")}
              >
                {t("months", { n: m })}
              </Link>
            ))}
          </nav>
        }
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <StatTile label={t("events")} value={nf.format(a.totals.events)} />
        <StatTile label={t("registrations")} value={nf.format(a.totals.registrations)} />
        <StatTile label={t("attendanceRate")} value={attendance === null ? "—" : `${attendance}%`} sub={t("pastOnly")} />
        <StatTile label={t("activeGroups", { groups: groupsWord })} value={`${activeGroups} / ${liveGroups}`} sub={t("activeSub")} />
        <StatTile label={t("rating")} value={a.totals.avg_rating === null ? "—" : `${nf.format(Number(a.totals.avg_rating))} / 5`} sub={t("responses", { n: a.totals.ratings })} />
      </div>

      <h2 className="mt-8 mb-3 text-lg font-semibold">{t("monthlyTitle")}</h2>
      <div className="grid gap-4 lg:grid-cols-3">
        {(["events", "registrations", "checked_in"] as const).map((key) => (
          <ChartCard
            key={key}
            title={t(`monthly.${key}`)}
            table={{ caption: t(`monthly.${key}`), showLabel: showTable, head: [t("colMonth"), t(`monthly.${key}`)], rows: a.monthly.map((m) => [monthLabel(m.month, locale), m[key]]) }}
          >
            <ColumnChart data={monthly(key)} valueName={t(`unit.${key}`)} locale={locale} height={180} ariaLabel={t(`monthly.${key}`)} />
          </ChartCard>
        ))}
      </div>

      <div className="mt-8 grid items-start gap-6 lg:grid-cols-2">
        <ChartCard
          title={t("perGroupTitle", { group: groupWord })}
          description={a.groups.filter((g) => g.events > 0).length > 12 ? t("top12") : undefined}
          empty={!perGroup.length}
          emptyText={t("noEvents")}
          table={{ caption: t("perGroupTitle", { group: groupWord }), showLabel: showTable, head: [groupWord, t("events"), t("registrations"), t("checkedIn")],
            rows: a.groups.map((g) => [g.name, g.events, g.registrations, g.checked_in]) }}
        >
          <RowChart data={perGroup} valueName={t("unit.events")} locale={locale} ariaLabel={t("perGroupTitle", { group: groupWord })} />
        </ChartCard>

        <section className="rounded-xl border bg-card p-4 sm:p-5">
          <h2 className="font-semibold">{t("topTitle")}</h2>
          <p className="mt-0.5 text-sm text-muted-foreground">{t("topDescription")}</p>
          {a.top_events.length ? (
            <ol className="mt-4 space-y-3">
              {a.top_events.map((e, i) => {
                const rate = percent(e.checked_in, e.confirmed);
                return (
                  <li key={e.id} className="flex items-start gap-3">
                    <span className="mt-0.5 w-5 shrink-0 text-right text-sm font-semibold text-muted-foreground tabular-nums">{i + 1}</span>
                    <div className="min-w-0 flex-1">
                      <Link href={`/dashboard/events/${e.id}/insights`} className="block truncate font-medium hover:underline">{e.title}</Link>
                      <p className="truncate text-xs text-muted-foreground">{e.group_name} · {formatEventStart(e.starts_at, ctx.org.timezone, locale)}</p>
                      <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden>
                        <div className="h-full rounded-full bg-primary" style={{ width: `${rate ?? 0}%` }} />
                      </div>
                    </div>
                    <div className="shrink-0 text-right text-sm">
                      <p className="font-semibold tabular-nums">{nf.format(e.checked_in)}</p>
                      <p className="text-xs text-muted-foreground">{rate === null ? "—" : t("ofConfirmed", { rate, confirmed: e.confirmed })}{e.rating ? ` · ${e.rating}★` : ""}</p>
                    </div>
                  </li>
                );
              })}
            </ol>
          ) : (
            <p className="mt-4 flex h-32 items-center justify-center rounded-lg bg-muted/50 text-sm text-muted-foreground">{t("noPastEvents")}</p>
          )}
        </section>
      </div>

      <section className="mt-8 rounded-xl border bg-card">
        <h2 id="groups-table-title" className="border-b px-4 py-3 font-semibold sm:px-5">{t("groupsTitle", { groups: groupsWord })}</h2>
        <div className="overflow-x-auto" tabIndex={0} role="region" aria-labelledby="groups-table-title">
          <table className="w-full text-sm">
            <thead className="text-left text-muted-foreground">
              <tr>
                <th scope="col" className="px-4 py-2 font-medium sm:px-5">{groupWord}</th>
                <th scope="col" className="px-3 py-2 text-right font-medium">{t("events")}</th>
                <th scope="col" className="px-3 py-2 text-right font-medium">{t("registrations")}</th>
                <th scope="col" className="px-3 py-2 text-right font-medium">{t("checkedIn")}</th>
                <th scope="col" className="px-4 py-2 text-right font-medium sm:px-5">{t("lastEvent")}</th>
              </tr>
            </thead>
            <tbody>
              {a.groups.map((g) => (
                <tr key={g.id} className="border-t">
                  <td className="px-4 py-2 sm:px-5">
                    <span className="inline-flex items-center gap-2">
                      <span className="size-2.5 rounded-full" style={{ background: g.color ?? "var(--muted-foreground)" }} aria-hidden />
                      {g.name}
                      {g.archived ? <span className="text-xs text-muted-foreground">({t("archived")})</span> : null}
                      {!g.events ? <span className="rounded bg-muted px-1.5 py-0.5 text-xs text-muted-foreground">{t("inactive")}</span> : null}
                    </span>
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums">{g.events}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{nf.format(g.registrations)}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{nf.format(g.checked_in)}</td>
                  <td className="px-4 py-2 text-right text-muted-foreground sm:px-5">{g.last_event ? formatEventStart(g.last_event, ctx.org.timezone, locale) : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
