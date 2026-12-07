import { CalendarClock, CircleSlash, Clock, Hourglass, Lock } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { registrationWindow, type PublicEvent } from "@/features/public/event";
import { formatEventStart } from "@/lib/dates";

/**
 * Registration box on the event page. Phase 4 shows availability; Phase 5
 * adds the actual form for each registration mode.
 */
export async function RegisterSection({ event }: { event: PublicEvent }) {
  const t = await getTranslations("public.register");
  const locale = await getLocale();
  const window = registrationWindow(event);
  const spotsLeft = event.capacity ? Math.max(event.capacity - event.confirmed_count, 0) : null;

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

  return (
    <div id="register" className="rounded-2xl border-2 border-primary/30 bg-card p-5 shadow-sm">
      <p className="text-lg font-semibold">{event.is_full ? t("joinWaitlist") : t("title")}</p>
      <p className="mt-1 text-sm text-muted-foreground">
        {event.is_full ? (
          <span className="inline-flex items-center gap-1"><Hourglass className="size-3.5" /> {t("fullWaitlist")}</span>
        ) : spotsLeft !== null ? (
          t("spotsLeft", { count: spotsLeft })
        ) : (
          t("openToAll")
        )}
      </p>
      {event.registration_deadline ? (
        <p className="mt-1 text-xs text-muted-foreground">{t("deadline", { when: formatEventStart(event.registration_deadline, event.timezone, locale) })}</p>
      ) : null}
    </div>
  );
}
