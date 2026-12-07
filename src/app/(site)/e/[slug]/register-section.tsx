import Link from "next/link";
import { CalendarClock, CircleSlash, Clock, Hourglass, Lock, Ticket } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { Button } from "@/components/ui/button";
import { registrationWindow, type PublicEvent } from "@/features/public/event";
import { displayName, getCurrentUser } from "@/lib/auth/session";
import { formatEventStart } from "@/lib/dates";
import { publicEnv } from "@/lib/env.public";
import { createAdminClient } from "@/lib/supabase/admin";
import { registrationLinks } from "@/lib/tickets.server";
import { createClient } from "@/lib/supabase/server";
import { RegisterForm } from "./register-form";

/** Registration box on the event page: availability + the form for the event's mode. */
export async function RegisterSection({ event }: { event: PublicEvent }) {
  const t = await getTranslations("public.register");
  const locale = await getLocale();
  const user = await getCurrentUser();
  const window = registrationWindow(event);
  const spotsLeft = event.capacity ? Math.max(event.capacity - event.confirmed_count, 0) : null;

  // Signed-in and already registered (by account, or earlier with the same email)?
  if (user) {
    const { data: mine } = await createAdminClient()
      .from("registrations")
      .select("id, status, token_version")
      .eq("event_id", event.id)
      .or(`user_id.eq.${user.id},email.eq."${user.email.replace(/"/g, "")}"`)
      .neq("status", "cancelled")
      .maybeSingle();
    if (mine) {
      const ticket = new URL(registrationLinks(event.slug, mine).ticket).pathname;
      return (
        <div className="rounded-2xl border-2 border-emerald-500/40 bg-emerald-50 p-5 dark:bg-emerald-500/10">
          <p className="flex items-center gap-2 font-semibold"><Ticket className="size-5 text-emerald-600" /> {mine.status === "waitlisted" ? t("youAreWaitlisted") : mine.status === "pending_verification" ? t("youArePending") : t("youAreIn")}</p>
          <Button asChild className="mt-4 w-full"><Link href={ticket}>{t("viewTicket")}</Link></Button>
        </div>
      );
    }
  }

  const closed = (icon: React.ReactNode, title: string, body?: string) => (
    <div className="rounded-2xl border bg-card p-5 text-center shadow-sm">
      <div className="mx-auto mb-3 flex size-10 items-center justify-center rounded-full bg-muted text-muted-foreground">{icon}</div>
      <p className="font-semibold">{title}</p>
      {body ? <p className="mt-1 text-sm text-muted-foreground">{body}</p> : null}
    </div>
  );

  if (window === "cancelled") return closed(<CircleSlash className="size-5" />, t("cancelled"));
  if (window === "ended") return closed(<Clock className="size-5" />, t("ended"));
  if (window === "notPublished") return closed(<Lock className="size-5" />, t("notPublished"));
  if (window === "notYetOpen") {
    return closed(<CalendarClock className="size-5" />, t("notYetOpen"), t("opensAt", { when: formatEventStart(event.registration_opens_at!, event.timezone, locale) }));
  }
  if (window === "closed") return closed(<Lock className="size-5" />, t("closed"));
  if (event.is_full && !event.waitlist_enabled) return closed(<CircleSlash className="size-5" />, t("full"));

  const supabase = await createClient();
  const { data: questions } = await supabase
    .from("event_questions")
    .select("id, label, help_text, type, options, required")
    .eq("event_id", event.id)
    .order("position");

  return (
    <div id="register" className="scroll-mt-24 rounded-2xl border-2 border-primary/30 bg-card p-5 shadow-sm">
      <p className="text-lg font-semibold">{event.is_full ? t("joinWaitlist") : t("title")}</p>
      <p className="mt-1 mb-4 text-sm text-muted-foreground">
        {event.is_full ? (
          <span className="inline-flex items-start gap-1"><Hourglass className="mt-0.5 size-3.5 shrink-0" /> {t("fullWaitlist")}</span>
        ) : spotsLeft !== null ? (
          t("spotsLeft", { count: spotsLeft })
        ) : (
          t("openToAll")
        )}
        {event.registration_deadline ? <span className="mt-1 block text-xs">{t("deadline", { when: formatEventStart(event.registration_deadline, event.timezone, locale) })}</span> : null}
      </p>
      <RegisterForm
        eventId={event.id}
        slug={event.slug}
        mode={event.registration_mode}
        isFull={Boolean(event.is_full)}
        questions={(questions ?? []).map((q) => ({ ...q, options: Array.isArray(q.options) ? (q.options as string[]) : [] }))}
        user={user ? { name: displayName(user), email: user.email } : null}
        allowedDomains={event.org.allowed_email_domains}
        turnstileSiteKey={publicEnv.NEXT_PUBLIC_TURNSTILE_SITE_KEY}
      />
    </div>
  );
}
