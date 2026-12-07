import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CalendarDays, CalendarPlus, Download, ExternalLink, Eye, Mail, MapPin, Tag, Users, Video } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { OrgAvatar } from "@/components/org-avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { getPublicEvent } from "@/features/public/event";
import { localized } from "@/features/public/localize";
import { brandStyle } from "@/lib/brand";
import { formatEventStart, formatTime, isSameLocalDay, timeZoneLabel } from "@/lib/dates";
import { publicEnv } from "@/lib/env.public";
import { googleCalendarUrl, mapsUrl } from "@/lib/ics";
import { htmlToText, sanitizeDescription } from "@/lib/sanitize";
import { coverUrl } from "@/lib/storage";
import { RegisterSection } from "./register-section";
import { ShareButtons } from "./share-buttons";

export async function generateMetadata({ params }: PageProps<"/e/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const event = await getPublicEvent(slug);
  if (!event) return {};
  const locale = await getLocale();
  const { title, description_html } = localized(event, locale);
  const cover = coverUrl(event.cover_path);
  return {
    title,
    description: htmlToText(description_html, 160) || `${event.org.name} · ${formatEventStart(event.starts_at, event.timezone, locale)}`,
    openGraph: { title, type: "website", images: cover ? [cover] : undefined },
    robots: event.status === "published" || event.status === "completed" ? undefined : { index: false },
  };
}

export default async function EventPage({ params }: PageProps<"/e/[slug]">) {
  const { slug } = await params;
  const event = await getPublicEvent(slug);
  if (!event) notFound();

  const t = await getTranslations("public.event");
  const tf = await getTranslations("eventForm");
  const locale = await getLocale();
  const { title, description_html, translated } = localized(event, locale);
  const cover = coverUrl(event.cover_path);
  const url = `${publicEnv.NEXT_PUBLIC_SITE_URL}/e/${event.slug}`;
  const tz = timeZoneLabel(event.timezone, new Date(event.starts_at), locale);
  const place = [event.venue, event.address].filter(Boolean).join(", ");
  const preview = event.status === "draft" || event.status === "pending_approval";
  const endLabel = isSameLocalDay(event.starts_at, event.ends_at, event.timezone)
    ? formatTime(event.ends_at, event.timezone)
    : formatEventStart(event.ends_at, event.timezone, locale);
  // descriptions were sanitized on write; sanitizing again on read is cheap defense in depth
  const safeDescription = sanitizeDescription(description_html);

  return (
    <article style={brandStyle(event.org.primary_color)} className="pb-20">
      {preview ? (
        <div className="bg-amber-100 px-4 py-2 text-center text-sm text-amber-900 dark:bg-amber-500/15 dark:text-amber-200">
          <Eye className="mr-1 inline size-4" /> {t("preview")}
        </div>
      ) : null}
      {event.status === "cancelled" ? (
        <div className="bg-red-600 px-4 py-3 text-center text-sm font-medium text-white">
          {t("cancelled")}{event.cancel_reason ? ` ${event.cancel_reason}` : ""}
        </div>
      ) : null}

      <header className="relative">
        <div className="relative h-56 overflow-hidden bg-primary/15 sm:h-80">
          {cover ? (
            <Image src={cover} alt="" fill priority sizes="100vw" className="object-cover" />
          ) : (
            <div aria-hidden="true" className="absolute inset-0" style={{ background: `linear-gradient(135deg, ${event.group?.color ?? event.org.primary_color}, color-mix(in oklab, ${event.group?.color ?? event.org.primary_color} 40%, black))` }} />
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-background via-background/20 to-transparent" />
        </div>
        <div className="relative mx-auto -mt-24 max-w-6xl px-4 sm:-mt-28 sm:px-6">
          <Link href={`/o/${event.org.slug}`} className="inline-flex items-center gap-2 rounded-full bg-background/90 py-1 pr-3 pl-1 text-sm font-medium shadow-sm backdrop-blur hover:underline">
            <OrgAvatar name={event.org.name} logoUrl={event.org.logo_url} color={event.org.primary_color} className="size-6 rounded-full text-[10px]" />
            {event.org.name}
          </Link>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {event.group ? (
              <Link href={`/o/${event.org.slug}?group=${event.group.slug}`} className="rounded-full bg-background/90 px-2.5 py-0.5 text-xs font-medium shadow-xs hover:underline">
                {event.group.name}
              </Link>
            ) : null}
            {event.category ? <Badge variant="secondary">{event.category}</Badge> : null}
          </div>
          <h1 className="mt-2 max-w-3xl text-3xl font-bold tracking-tight text-balance sm:text-5xl">{title}</h1>
          {translated ? <p className="mt-2 text-xs text-muted-foreground">{t("translated")}</p> : null}
        </div>
      </header>

      <div className="mx-auto mt-8 grid max-w-6xl gap-8 px-4 sm:px-6 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="min-w-0 space-y-8">
          <section className="grid gap-3 sm:grid-cols-2" aria-label={t("keyInfo")}>
            <div className="flex gap-3 rounded-2xl border bg-card p-4">
              <CalendarDays className="mt-0.5 size-5 shrink-0 text-primary" />
              <div className="text-sm">
                <div className="font-semibold">{formatEventStart(event.starts_at, event.timezone, locale)} – {endLabel}</div>
                <div className="text-muted-foreground">{t("timezone", { tz })}</div>
                <div className="mt-2 flex flex-wrap gap-2">
                  <Button asChild variant="outline" size="sm"><a href={`/e/${event.slug}/calendar.ics`}><Download className="size-3.5" /> {t("ics")}</a></Button>
                  <Button asChild variant="outline" size="sm">
                    <a href={googleCalendarUrl({ title, start: event.starts_at, end: event.ends_at, location: place || url, description: url })} target="_blank" rel="noopener noreferrer">
                      <CalendarPlus className="size-3.5" /> Google
                    </a>
                  </Button>
                </div>
              </div>
            </div>
            <div className="flex gap-3 rounded-2xl border bg-card p-4">
              {event.location_type === "online" ? <Video className="mt-0.5 size-5 shrink-0 text-primary" /> : <MapPin className="mt-0.5 size-5 shrink-0 text-primary" />}
              <div className="text-sm">
                {event.location_type !== "online" ? (
                  <>
                    <div className="font-semibold">{event.venue}</div>
                    {event.address ? <div className="text-muted-foreground">{event.address}</div> : null}
                    <a href={mapsUrl(place)} target="_blank" rel="noopener noreferrer" className="mt-1 inline-flex items-center gap-1 text-primary underline-offset-4 hover:underline">
                      {t("map")} <ExternalLink className="size-3" />
                    </a>
                  </>
                ) : null}
                {event.location_type !== "in_person" ? (
                  <div className={event.location_type === "hybrid" ? "mt-2" : ""}>
                    <div className="font-semibold">{tf("location.online")}</div>
                    <div className="text-muted-foreground">{t("onlineLinkAfter")}</div>
                  </div>
                ) : null}
              </div>
            </div>
          </section>

          {safeDescription ? (
            <section aria-labelledby="about-heading">
              <h2 id="about-heading" className="mb-3 text-xl font-semibold">{t("about")}</h2>
              <div className="prose-event text-[15px]" dangerouslySetInnerHTML={{ __html: safeDescription }} />
            </section>
          ) : null}

          {event.tags.length ? (
            <ul className="flex flex-wrap gap-2" aria-label={t("tags")}>
              {event.tags.map((tag) => (
                <li key={tag}>
                  <Link href={`/o/${event.org.slug}?tag=${encodeURIComponent(tag)}`} className="inline-flex items-center gap-1 rounded-full border px-3 py-1 text-sm hover:bg-muted">
                    <Tag className="size-3.5" /> {tag}
                  </Link>
                </li>
              ))}
            </ul>
          ) : null}

          {event.contact_name || event.contact_email ? (
            <section className="rounded-2xl border bg-card p-4 text-sm" aria-labelledby="contact-heading">
              <h2 id="contact-heading" className="font-semibold">{t("contact")}</h2>
              <p className="mt-1 text-muted-foreground">
                {event.contact_name}
                {event.contact_email ? (
                  <a href={`mailto:${event.contact_email}`} className="ml-2 inline-flex items-center gap-1 text-primary underline-offset-4 hover:underline">
                    <Mail className="size-3.5" /> {event.contact_email}
                  </a>
                ) : null}
              </p>
            </section>
          ) : null}
        </div>

        <aside className="space-y-4 lg:sticky lg:top-20 lg:self-start">
          <RegisterSection event={event} />
          {event.capacity ? (
            <p className="flex items-center justify-center gap-1.5 text-sm text-muted-foreground">
              <Users className="size-4" /> {t("capacity", { registered: event.confirmed_count, capacity: event.capacity })}
            </p>
          ) : null}
          <div className="rounded-2xl border bg-card p-4">
            <h2 className="mb-3 text-sm font-semibold">{t("share.title")}</h2>
            <ShareButtons url={url} title={title} />
          </div>
        </aside>
      </div>
    </article>
  );
}
