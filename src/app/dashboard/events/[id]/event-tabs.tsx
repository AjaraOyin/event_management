import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { cn } from "@/lib/utils";

/** Sub-navigation shared by an event's dashboard pages. */
export async function EventTabs({ eventId, active, counts }: { eventId: string; active: "overview" | "registrations" | "attendance" | "insights" | "flyer"; counts?: { registrations: number; attendance: number } }) {
  const t = await getTranslations("eventTabs");
  const tabs = [
    { key: "overview", href: `/dashboard/events/${eventId}`, label: t("overview") },
    { key: "registrations", href: `/dashboard/events/${eventId}/registrations`, label: t("registrations"), count: counts?.registrations },
    { key: "attendance", href: `/dashboard/events/${eventId}/attendance`, label: t("attendance"), count: counts?.attendance },
    { key: "insights", href: `/dashboard/events/${eventId}/insights`, label: t("insights") },
    { key: "flyer", href: `/dashboard/events/${eventId}/flyer`, label: t("flyer") },
  ] as const;
  return (
    <nav className="mb-6 flex gap-1 overflow-x-auto border-b" aria-label={t("label")}>
      {tabs.map((tab) => (
        <Link
          key={tab.key}
          href={tab.href}
          aria-current={active === tab.key ? "page" : undefined}
          className={cn(
            "-mb-px border-b-2 border-transparent px-3 py-2.5 text-sm font-medium whitespace-nowrap text-muted-foreground hover:text-foreground",
            active === tab.key && "border-primary text-foreground",
          )}
        >
          {tab.label}
          {"count" in tab && tab.count !== undefined ? <span className="ml-1.5 rounded-full bg-muted px-1.5 py-0.5 text-xs tabular-nums">{tab.count}</span> : null}
        </Link>
      ))}
    </nav>
  );
}
