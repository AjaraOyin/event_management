import type { Metadata } from "next";
import Link from "next/link";
import { CalendarCheck2, Hourglass, MailCheck, Ticket } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { EmptyState } from "@/components/empty-state";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { requireUser } from "@/lib/auth/session";
import { dateBadge, formatEventStart, timeZoneLabel } from "@/lib/dates";
import { createAdminClient } from "@/lib/supabase/admin";
import { registrationLinks } from "@/lib/tickets.server";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("me");
  return { title: t("title") };
}

/**
 * A participant's registrations. Registrations made earlier without an
 * account (same email) are linked to the account here: the email was
 * verified by Supabase Auth at sign-in, so it's safe to claim them.
 */
export default async function MyEventsPage() {
  const user = await requireUser("/me");
  const t = await getTranslations("me");
  const locale = await getLocale();
  const db = createAdminClient();

  await db.from("registrations").update({ user_id: user.id }).eq("email", user.email.toLowerCase()).is("user_id", null);

  const { data: regs } = await db
    .from("registrations")
    .select("id, status, token_version, created_at, check_ins(checked_in_at), event:events!inner(id, slug, title, starts_at, ends_at, timezone, status, venue, location_type, org:organizations!inner(name))")
    .eq("user_id", user.id)
    .order("created_at", { ascending: false })
    .limit(200);

  const now = new Date();
  const all = (regs ?? []).map((r) => ({ ...r, ticket: new URL(registrationLinks(r.event.slug, r).ticket).pathname, attended: Boolean(r.check_ins) }));
  const upcoming = all
    .filter((r) => r.status !== "cancelled" && r.event.status !== "cancelled" && new Date(r.event.ends_at) >= now)
    .sort((a, b) => a.event.starts_at.localeCompare(b.event.starts_at));
  const past = all.filter((r) => r.status === "confirmed" && new Date(r.event.ends_at) < now);

  const statusBadge = (r: (typeof all)[number]) =>
    r.status === "waitlisted" ? <Badge variant="outline" className="gap-1"><Hourglass className="size-3" /> {t("waitlisted")}</Badge>
      : r.status === "pending_verification" ? <Badge variant="outline" className="gap-1"><MailCheck className="size-3" /> {t("pending")}</Badge>
        : <Badge className="gap-1 bg-emerald-700 text-white"><Ticket className="size-3" /> {t("confirmed")}</Badge>;

  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6">
      <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{t("title")}</h1>

      <section className="mt-8" aria-labelledby="upcoming-heading">
        <h2 id="upcoming-heading" className="mb-4 text-sm font-semibold tracking-wide text-muted-foreground uppercase">{t("upcoming")}</h2>
        {upcoming.length ? (
          <ul className="space-y-3">
            {upcoming.map((r) => {
              const b = dateBadge(r.event.starts_at, r.event.timezone, locale);
              return (
                <li key={r.id} className="flex items-center gap-4 rounded-2xl border bg-card p-4 shadow-xs">
                  <div className="flex w-14 shrink-0 flex-col items-center rounded-xl bg-primary/10 py-2 text-primary">
                    <span className="text-2xl leading-none font-bold">{b.day}</span>
                    <span className="text-[11px] font-semibold">{b.month}</span>
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs text-muted-foreground">{r.event.org.name}</p>
                    <Link href={`/e/${r.event.slug}`} className="block truncate font-semibold hover:underline">{r.event.title}</Link>
                    <p className="text-sm text-muted-foreground">{formatEventStart(r.event.starts_at, r.event.timezone, locale)} {timeZoneLabel(r.event.timezone, new Date(r.event.starts_at), locale)}</p>
                    <div className="mt-1.5">{statusBadge(r)}</div>
                  </div>
                  <Button asChild size="sm"><Link href={r.ticket}><Ticket className="size-4" /> {t("ticket")}</Link></Button>
                </li>
              );
            })}
          </ul>
        ) : (
          <EmptyState icon={Ticket} title={t("emptyTitle")} body={t("emptyBody")} />
        )}
      </section>

      {past.length ? (
        <section className="mt-10" aria-labelledby="past-heading">
          <h2 id="past-heading" className="mb-4 text-sm font-semibold tracking-wide text-muted-foreground uppercase">{t("past")}</h2>
          <ul className="divide-y rounded-2xl border bg-card">
            {past.map((r) => (
              <li key={r.id} className="flex items-center gap-3 p-4 text-sm">
                <div className="min-w-0 flex-1">
                  <Link href={`/e/${r.event.slug}`} className="block truncate font-medium hover:underline">{r.event.title}</Link>
                  <p className="text-muted-foreground">{formatEventStart(r.event.starts_at, r.event.timezone, locale)}</p>
                </div>
                {r.attended ? (
                  <Badge variant="secondary" className="gap-1"><CalendarCheck2 className="size-3" /> {t("attended")}</Badge>
                ) : (
                  <Badge variant="outline">{t("missed")}</Badge>
                )}
              </li>
            ))}
          </ul>
          <p className="mt-3 text-xs text-muted-foreground">{t("certificatesSoon")}</p>
        </section>
      ) : null}
    </div>
  );
}
