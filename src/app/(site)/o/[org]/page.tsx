import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowRight, CalendarSearch } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { EmptyState } from "@/components/empty-state";
import { EventCard } from "@/components/events/event-card";
import { OrgAvatar } from "@/components/org-avatar";
import { Button } from "@/components/ui/button";
import { filtersToQuery, hasActiveFilters, parseFilters } from "@/features/public/filters";
import { filterOptions, getPublicOrg, listUpcoming, PAGE_SIZE } from "@/features/public/queries";
import { brandStyle } from "@/lib/brand";
import { groupLabel } from "@/lib/org/context";
import { FilterBar } from "./filter-bar";

export async function generateMetadata({ params }: PageProps<"/o/[org]">): Promise<Metadata> {
  const { org: slug } = await params;
  const org = await getPublicOrg(slug);
  const t = await getTranslations("public.org");
  if (!org) return { title: t("notFound") };
  return {
    title: t("metaTitle", { org: org.name }),
    description: t("metaDescription", { org: org.name }),
    openGraph: org.logo_url ? { images: [org.logo_url] } : undefined,
  };
}

export default async function OrgLandingPage({ params, searchParams }: PageProps<"/o/[org]">) {
  const { org: slug } = await params;
  const org = await getPublicOrg(slug);
  if (!org) notFound();

  const filters = parseFilters(await searchParams);
  const t = await getTranslations("public.org");
  const locale = await getLocale();
  const [{ events, total }, options] = await Promise.all([listUpcoming(org, filters), filterOptions(org.id)]);
  const label = groupLabel(org, locale);
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div style={brandStyle(org.primary_color)}>
      <section className="relative overflow-hidden border-b bg-primary/5">
        <div aria-hidden="true" className="pointer-events-none absolute -top-32 -right-32 size-96 rounded-full bg-primary/20 blur-3xl" />
        <div className="relative mx-auto flex max-w-6xl flex-col gap-6 px-4 py-10 sm:flex-row sm:items-center sm:px-6 sm:py-14">
          <OrgAvatar name={org.name} logoUrl={org.logo_url} color={org.primary_color} className="size-16 rounded-2xl text-lg shadow-sm" />
          <div className="flex-1">
            <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">{org.name}</h1>
            <p className="mt-2 text-muted-foreground">{t("tagline")}</p>
          </div>
          <Button asChild variant="outline" className="w-fit">
            <Link href={`/o/${org.slug}/past`}>{t("pastEvents")} <ArrowRight className="size-4" /></Link>
          </Button>
        </div>
      </section>

      <div className="mx-auto w-full max-w-6xl px-4 pt-8 pb-20 sm:px-6">
        <FilterBar filters={filters} groups={options.groups} categories={options.categories} groupsLabel={label} />

        <div className="mt-6 mb-4 flex items-baseline justify-between">
          <h2 className="text-xl font-semibold">{hasActiveFilters(filters) ? t("results") : t("upcoming")}</h2>
          <p className="text-sm text-muted-foreground" aria-live="polite">{t("count", { count: total })}</p>
        </div>

        {events.length ? (
          <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {events.map((e, i) => (
              <li key={e.id}><EventCard event={e} priority={i < 3} /></li>
            ))}
          </ul>
        ) : (
          <EmptyState
            icon={CalendarSearch}
            title={hasActiveFilters(filters) ? t("noResultsTitle") : t("noEventsTitle")}
            body={hasActiveFilters(filters) ? t("noResultsBody") : t("noEventsBody")}
            action={hasActiveFilters(filters) ? <Button asChild variant="outline"><Link href={`/o/${org.slug}`}>{t("clearFilters")}</Link></Button> : undefined}
          />
        )}

        {pages > 1 ? (
          <nav className="mt-10 flex items-center justify-center gap-2" aria-label={t("pagination")}>
            {filters.page > 1 ? (
              <Button asChild variant="outline"><Link href={`/o/${org.slug}${filtersToQuery({ ...filters, page: filters.page - 1 })}`}>{t("previous")}</Link></Button>
            ) : null}
            <span className="px-3 text-sm text-muted-foreground">{t("pageOf", { page: filters.page, pages })}</span>
            {filters.page < pages ? (
              <Button asChild variant="outline"><Link href={`/o/${org.slug}${filtersToQuery({ ...filters, page: filters.page + 1 })}`}>{t("next")}</Link></Button>
            ) : null}
          </nav>
        ) : null}
      </div>
    </div>
  );
}
