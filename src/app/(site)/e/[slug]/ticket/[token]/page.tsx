import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CalendarDays, CalendarPlus, Clock, Download, ExternalLink, Hourglass, MailCheck, MapPin, Video, XCircle } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { OrgAvatar } from "@/components/org-avatar";
import { Button } from "@/components/ui/button";
import { brandStyle } from "@/lib/brand";
import { formatEventStart, formatTime, isSameLocalDay, timeZoneLabel } from "@/lib/dates";
import { googleCalendarUrl, mapsUrl } from "@/lib/ics";
import { qrSvg } from "@/lib/qr";
import { registrationFromToken, registrationLinks, ticketCodeFor } from "@/lib/tickets.server";
import { createAdminClient } from "@/lib/supabase/admin";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("ticket");
  return { title: t("metaTitle"), robots: { index: false, follow: false } };
}

/**
 * A participant's ticket. Possession of the signed link is the credential
 * (no account needed), so the page is noindex and the link is revoked when
 * the registration is cancelled.
 */
export default async function TicketPage({ params }: PageProps<"/e/[slug]/ticket/[token]">) {
  const { slug, token } = await params;
  const reg = await registrationFromToken("ticket", token);
  if (!reg || reg.event.slug !== slug) notFound();

  const t = await getTranslations("ticket");
  const locale = await getLocale();
  const e = reg.event;
  const links = registrationLinks(e.slug, reg);
  const confirmed = reg.status === "confirmed" && e.status !== "cancelled";
  const ended = new Date(e.ends_at) < new Date();
  const svg = confirmed ? await qrSvg(links.ticket) : null;
  const code = confirmed ? ticketCodeFor(reg) : null;
  const { data: checkIn } = await createAdminClient().from("check_ins").select("checked_in_at").eq("registration_id", reg.id).maybeSingle();
  const place = [e.venue, e.address].filter(Boolean).join(", ");
  const end = isSameLocalDay(e.starts_at, e.ends_at, e.timezone) ? formatTime(e.ends_at, e.timezone) : formatEventStart(e.ends_at, e.timezone, locale);

  const status = e.status === "cancelled"
    ? { icon: XCircle, cls: "bg-red-600 text-white", text: t("status.eventCancelled") }
    : reg.status === "confirmed"
      ? null
      : reg.status === "waitlisted"
        ? { icon: Hourglass, cls: "bg-amber-500 text-white", text: t("status.waitlisted") }
        : reg.status === "pending_verification"
          ? { icon: MailCheck, cls: "bg-sky-600 text-white", text: t("status.pending") }
          : { icon: XCircle, cls: "bg-muted text-foreground", text: t("status.cancelled") };

  return (
    <div className="mx-auto w-full max-w-md px-4 py-8 sm:py-12" style={brandStyle(e.org.primary_color)}>
      <div className="overflow-hidden rounded-3xl border bg-card shadow-lg">
        <div className="flex items-center gap-3 bg-primary px-5 py-4 text-primary-foreground">
          <OrgAvatar name={e.org.name} logoUrl={e.org.logo_url} color={e.org.primary_color} className="size-9 rounded-lg text-xs ring-2 ring-white/40" />
          <div className="min-w-0">
            <p className="truncate text-sm opacity-90">{e.org.name}</p>
            <h1 className="truncate font-semibold">{e.title}</h1>
          </div>
        </div>

        {status ? (
          <div className={`flex items-center gap-2 px-5 py-2.5 text-sm font-medium ${status.cls}`}>
            <status.icon className="size-4" /> {status.text}
          </div>
        ) : null}

        <div className="px-5 pt-5 text-center">
          <p className="text-xs tracking-wide text-muted-foreground uppercase">{t("holder")}</p>
          <p className="text-xl font-bold">{reg.name}</p>
          <p className="text-sm text-muted-foreground">{reg.email}</p>
          {checkIn ? (
            <p className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-3 py-1 text-sm font-semibold text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300">
              ✓ {t("checkedInAt", { time: formatTime(checkIn.checked_in_at, e.timezone) })}
            </p>
          ) : null}
        </div>

        {svg ? (
          <div className="px-5 pt-5">
            <div className="mx-auto w-full max-w-64 rounded-2xl border bg-white p-3 [&_svg]:h-auto [&_svg]:w-full" role="img" aria-label={t("qrAlt")} dangerouslySetInnerHTML={{ __html: svg }} />
            <p className="mt-3 text-center text-sm text-muted-foreground">{ended ? t("ended") : t("showAtEntrance")}</p>
            {code ? (
              <p className="mt-2 text-center text-sm text-muted-foreground">
                {t("code")} <span className="font-mono text-base font-bold tracking-[0.2em] text-foreground">{code}</span>
              </p>
            ) : null}
          </div>
        ) : null}

        {/* perforation */}
        <div className="relative my-5 border-t-2 border-dashed">
          <span className="absolute -top-3 -left-3 size-6 rounded-full bg-background" />
          <span className="absolute -top-3 -right-3 size-6 rounded-full bg-background" />
        </div>

        <div className="space-y-3 px-5 pb-5 text-sm">
          <p className="flex gap-2.5"><CalendarDays className="mt-0.5 size-4 shrink-0 text-primary" /><span>{formatEventStart(e.starts_at, e.timezone, locale)} – {end} <span className="text-muted-foreground">({timeZoneLabel(e.timezone, new Date(e.starts_at), locale)})</span></span></p>
          {e.location_type !== "online" ? (
            <p className="flex gap-2.5"><MapPin className="mt-0.5 size-4 shrink-0 text-primary" /><a href={mapsUrl(place)} target="_blank" rel="noopener noreferrer" className="underline-offset-4 hover:underline">{place}</a></p>
          ) : null}
          {e.location_type !== "in_person" && e.online_url && confirmed ? (
            <p className="flex gap-2.5"><Video className="mt-0.5 size-4 shrink-0 text-primary" /><a href={e.online_url} target="_blank" rel="noopener noreferrer" className="font-medium break-all text-primary underline-offset-4 hover:underline">{t("joinOnline")} <ExternalLink className="inline size-3" /></a></p>
          ) : null}
        </div>
      </div>

      {confirmed && !ended ? (
        <div className="mt-5 grid grid-cols-2 gap-2">
          <Button asChild variant="outline"><a href={`/e/${e.slug}/ticket/${token}/qr.png`} download={`ticket-${e.slug}.png`}><Download className="size-4" /> {t("downloadQr")}</a></Button>
          <Button asChild variant="outline">
            <a href={googleCalendarUrl({ title: e.title, start: e.starts_at, end: e.ends_at, location: place || undefined, description: links.ticket })} target="_blank" rel="noopener noreferrer">
              <CalendarPlus className="size-4" /> {t("addToCalendar")}
            </a>
          </Button>
        </div>
      ) : null}

      <div className="mt-5 flex flex-col items-center gap-2 text-sm">
        <Link href={`/e/${e.slug}`} className="text-primary underline-offset-4 hover:underline">{t("eventPage")}</Link>
        {reg.status !== "cancelled" && e.status !== "cancelled" && !ended ? (
          <Link href={new URL(links.cancel).pathname} className="text-muted-foreground underline-offset-4 hover:underline">{t("cancel")}</Link>
        ) : null}
        <p className="mt-2 flex items-center gap-1.5 text-xs text-muted-foreground"><Clock className="size-3.5" /> {t("keepPrivate")}</p>
      </div>
    </div>
  );
}
