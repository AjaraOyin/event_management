import "server-only";
import { format } from "date-fns";
import { enUS, fr } from "date-fns/locale";
import { isSameLocalDay, timeZoneLabel, toZoned } from "@/lib/dates";
import { publicEnv } from "@/lib/env.public";
import { qrSvg } from "@/lib/qr";
import type { ManagedEvent } from "@/features/events/access";
import type { OrgContext } from "@/lib/org/context";
import type { FlyerFacts } from "./model";

type Locale = "en" | "fr";
const LOCALES = { en: enUS, fr };
const ONLINE = { en: "Online", fr: "En ligne" };

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Date and time lines in the event's own timezone, e.g. "Saturday 14 March 2026" / "18:00 – 20:00 · GMT+1". */
export function whenLines(startsAt: string, endsAt: string, timeZone: string, locale: Locale) {
  const opts = { locale: LOCALES[locale] };
  const s = toZoned(startsAt, timeZone);
  const e = toZoned(endsAt, timeZone);
  const tz = timeZoneLabel(timeZone, new Date(startsAt), locale);
  if (isSameLocalDay(startsAt, endsAt, timeZone)) {
    return { dateLine: cap(format(s, "EEEE d MMMM yyyy", opts)), timeLine: `${format(s, "HH:mm")} – ${format(e, "HH:mm")} · ${tz}` };
  }
  const sameYear = format(s, "yyyy") === format(e, "yyyy");
  return {
    dateLine: `${cap(format(s, sameYear ? "EEE d MMM" : "EEE d MMM yyyy", opts))} – ${format(e, "EEE d MMM yyyy", opts)}`,
    timeLine: `${format(s, "HH:mm")} · ${tz}`,
  };
}

export function placeLine(event: Pick<ManagedEvent, "location_type" | "venue" | "address">, locale: Locale) {
  if (event.location_type === "online") return ONLINE[locale];
  const where = [event.venue, event.address].filter(Boolean).join(", ");
  return event.location_type === "hybrid" ? `${where} + ${ONLINE[locale].toLowerCase()}` : where;
}

/** Title/description in the flyer language when the event has a translation for it. */
export function localizedText(event: Pick<ManagedEvent, "title" | "description_html" | "content_locale" | "translations">, locale: Locale) {
  if (event.content_locale === locale) return { title: event.title, html: event.description_html ?? "" };
  const tr = ((event.translations ?? {}) as Record<string, { title?: string; description_html?: string }>)[locale];
  return { title: tr?.title || event.title, html: tr?.description_html || event.description_html || "" };
}

export async function flyerFacts(ctx: OrgContext, event: ManagedEvent, locale: Locale): Promise<FlyerFacts> {
  const url = `${publicEnv.NEXT_PUBLIC_SITE_URL}/e/${event.slug}`;
  const asset = (kind: string) => `/dashboard/events/${event.id}/flyer/asset?kind=${kind}`;
  return {
    title: localizedText(event, locale).title,
    orgName: ctx.org.name,
    group: event.group?.name ?? null,
    ...whenLines(event.starts_at, event.ends_at, event.timezone, locale),
    place: placeLine(event, locale),
    shortUrl: url.replace(/^https?:\/\//, ""),
    qrSvg: await qrSvg(url),
    logoSrc: ctx.org.logo_url ? asset("logo") : null,
    coverSrc: event.cover_path ? asset("cover") : null,
  };
}
