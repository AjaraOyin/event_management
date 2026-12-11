import Image from "next/image";
import Link from "next/link";
import { CalendarDays, MapPin, Video } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { localized } from "@/features/public/localize";
import type { CardEvent } from "@/features/public/queries";
import { dateBadge, eventPhase, formatEventStart, timeZoneLabel } from "@/lib/dates";
import { coverUrl } from "@/lib/storage";
import { cn } from "@/lib/utils";

/** Public event card: big date badge, cover, group chip, title, spots left. */
export function EventCard({
  event,
  past = false,
  priority = false,
  heading: Heading = "h3",
}: {
  event: CardEvent;
  past?: boolean;
  priority?: boolean;
  /** Keep heading levels in order: "h2" when the list sits directly under the page's h1. */
  heading?: "h2" | "h3";
}) {
  const t = useTranslations("public.card");
  const locale = useLocale();
  const { title } = localized(event, locale);
  const badge = dateBadge(event.starts_at, event.timezone, locale);
  const cover = coverUrl(event.cover_path);
  const color = event.group?.color ?? "var(--primary)";
  const live = eventPhase(event.starts_at, event.ends_at) === "ongoing";
  const spotsLeft = event.capacity ? Math.max(event.capacity - event.confirmed_count, 0) : null;
  const low = spotsLeft !== null && event.capacity ? spotsLeft <= Math.max(3, event.capacity * 0.15) : false;

  return (
    <Link
      href={`/e/${event.slug}`}
      className="group flex h-full flex-col overflow-hidden rounded-2xl border bg-card shadow-xs transition duration-200 hover:-translate-y-1 hover:shadow-lg focus-visible:outline-2 focus-visible:outline-offset-2 motion-reduce:transition-none motion-reduce:hover:translate-y-0"
    >
      <div className="relative aspect-[16/9] overflow-hidden bg-muted">
        {cover ? (
          <Image
            src={cover}
            alt=""
            fill
            priority={priority}
            sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
            className={cn("object-cover transition duration-500 group-hover:scale-105 motion-reduce:transition-none", past && "grayscale-[40%]")}
          />
        ) : (
          <div aria-hidden="true" className="absolute inset-0" style={{ background: `linear-gradient(135deg, ${color}, color-mix(in oklab, ${color} 45%, black))` }}>
            <div className="absolute inset-0 opacity-20 [background-image:radial-gradient(white_1px,transparent_1px)] [background-size:16px_16px]" />
          </div>
        )}
        <div className="absolute top-3 left-3 flex w-14 flex-col items-center rounded-xl bg-background/95 py-1.5 shadow-md backdrop-blur">
          <span className="text-2xl leading-none font-bold tabular-nums">{badge.day}</span>
          <span className="text-[11px] font-semibold tracking-wide text-primary">{badge.month}</span>
        </div>
        {live ? (
          <span className="absolute top-3 right-3 inline-flex items-center gap-1.5 rounded-full bg-red-600 px-2.5 py-1 text-xs font-semibold text-white shadow">
            <span className="size-1.5 animate-pulse rounded-full bg-white" /> {t("live")}
          </span>
        ) : null}
      </div>

      <div className="flex flex-1 flex-col p-4">
        {event.group ? (
          <span className="inline-flex w-fit items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium" style={{ backgroundColor: `color-mix(in oklab, ${color} 14%, transparent)`, color: `color-mix(in oklab, ${color} 55%, var(--foreground))` }}>
            {event.group.name}
          </span>
        ) : null}
        <Heading className="mt-2 line-clamp-2 text-lg leading-snug font-semibold group-hover:underline">{title}</Heading>
        <p className="mt-2 flex items-center gap-1.5 text-sm text-muted-foreground">
          <CalendarDays className="size-4 shrink-0" aria-hidden="true" />
          {formatEventStart(event.starts_at, event.timezone, locale)} · {timeZoneLabel(event.timezone, new Date(event.starts_at), locale)}
        </p>
        <p className="mt-1 flex items-center gap-1.5 text-sm text-muted-foreground">
          {event.location_type === "online" ? <Video className="size-4 shrink-0" aria-hidden="true" /> : <MapPin className="size-4 shrink-0" aria-hidden="true" />}
          <span className="truncate">{event.location_type === "online" ? t("online") : event.venue ?? t("inPerson")}{event.location_type === "hybrid" ? ` · ${t("online")}` : ""}</span>
        </p>
        {!past ? (
          <div className="mt-auto pt-4 text-sm font-medium">
            {event.is_full ? (
              <span className="text-amber-700 dark:text-amber-400">{event.waitlist_enabled ? t("waitlist") : t("full")}</span>
            ) : spotsLeft !== null ? (
              <span className={low ? "text-amber-700 dark:text-amber-400" : "text-primary"}>{t("spotsLeft", { count: spotsLeft })}</span>
            ) : (
              <span className="text-primary">{t("open")}</span>
            )}
          </div>
        ) : null}
      </div>
    </Link>
  );
}
