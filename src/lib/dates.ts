import { TZDate } from "@date-fns/tz";
import { format, type Locale as DateFnsLocale } from "date-fns";
import { enUS, fr } from "date-fns/locale";

/** Store UTC, display in the org/event timezone, always show the zone label. */

const dateFnsLocales: Record<string, DateFnsLocale> = { en: enUS, fr };

export function toZoned(iso: string | Date, timeZone: string) {
  return new TZDate(new Date(iso), timeZone);
}

/** e.g. "Sat 14 Dec, 18:00" (fr: "sam. 14 déc., 18:00") */
export function formatEventStart(iso: string, timeZone: string, locale: string) {
  return format(toZoned(iso, timeZone), "EEE d MMM, HH:mm", { locale: dateFnsLocales[locale] ?? enUS });
}

/** Short zone label like "GMT+2" for display next to times. */
export function timeZoneLabel(timeZone: string, at: Date = new Date(), locale = "en") {
  const part = new Intl.DateTimeFormat(locale, { timeZone, timeZoneName: "short" })
    .formatToParts(at)
    .find((p) => p.type === "timeZoneName");
  return part?.value ?? timeZone;
}

/** Big date badge parts for event cards: { day: "14", month: "DEC" } */
export function dateBadge(iso: string, timeZone: string, locale: string) {
  const zoned = toZoned(iso, timeZone);
  const opts = { locale: dateFnsLocales[locale] ?? enUS };
  return { day: format(zoned, "d", opts), month: format(zoned, "MMM", opts).replace(".", "").toUpperCase() };
}

export type EventPhase = "upcoming" | "ongoing" | "past";

/** Upcoming / Ongoing / Past is computed from time, not from the stored status. */
export function eventPhase(startsAt: string, endsAt: string, now: Date = new Date()): EventPhase {
  if (now < new Date(startsAt)) return "upcoming";
  if (now <= new Date(endsAt)) return "ongoing";
  return "past";
}

/** "18:00" in the event timezone */
export function formatTime(iso: string, timeZone: string) {
  return format(toZoned(iso, timeZone), "HH:mm");
}

/** Do two instants fall on the same calendar day in this timezone? */
export function isSameLocalDay(a: string, b: string, timeZone: string) {
  return format(toZoned(a, timeZone), "yyyy-MM-dd") === format(toZoned(b, timeZone), "yyyy-MM-dd");
}
