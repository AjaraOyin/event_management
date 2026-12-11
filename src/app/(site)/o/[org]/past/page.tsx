import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, History } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { EmptyState } from "@/components/empty-state";
import { EventCard } from "@/components/events/event-card";
import { Button } from "@/components/ui/button";
import { getPublicOrg, listPast, PAGE_SIZE } from "@/features/public/queries";
import { brandAttrs } from "@/lib/brand";

export async function generateMetadata({ params }: PageProps<"/o/[org]/past">): Promise<Metadata> {
  const { org: slug } = await params;
  const org = await getPublicOrg(slug);
  const t = await getTranslations("public.past");
  return { title: org ? t("metaTitle", { org: org.name }) : undefined };
}

export default async function PastEventsPage({ params, searchParams }: PageProps<"/o/[org]/past">) {
  const { org: slug } = await params;
  const org = await getPublicOrg(slug);
  if (!org) notFound();
  const sp = await searchParams;
  const page = Math.max(1, Math.min(500, Number.parseInt(String(sp.page ?? "1"), 10) || 1));
  const t = await getTranslations("public.past");
  const { events, total } = await listPast(org.id, page);
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div className="mx-auto w-full max-w-6xl px-4 pt-8 pb-20 sm:px-6" {...brandAttrs(org.primary_color)}>
      <Button asChild variant="ghost" size="sm" className="-ml-2"><Link href={`/o/${org.slug}`}><ArrowLeft className="size-4" /> {org.name}</Link></Button>
      <h1 className="mt-3 text-3xl font-bold tracking-tight">{t("title")}</h1>
      <p className="mt-1 mb-8 text-muted-foreground">{t("subtitle", { count: total })}</p>

      {events.length ? (
        <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {events.map((e) => <li key={e.id}><EventCard event={e} past heading="h2" /></li>)}
        </ul>
      ) : (
        <EmptyState icon={History} title={t("emptyTitle")} body={t("emptyBody")} />
      )}

      {pages > 1 ? (
        <nav className="mt-10 flex items-center justify-center gap-2" aria-label={t("pagination")}>
          {page > 1 ? <Button asChild variant="outline"><Link href={`?page=${page - 1}`}>{t("previous")}</Link></Button> : null}
          <span className="px-3 text-sm text-muted-foreground">{t("pageOf", { page, pages })}</span>
          {page < pages ? <Button asChild variant="outline"><Link href={`?page=${page + 1}`}>{t("next")}</Link></Button> : null}
        </nav>
      ) : null}
    </div>
  );
}
