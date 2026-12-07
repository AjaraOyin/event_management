import { getFormatter, getTranslations } from "next-intl/server";
import { Badge } from "@/components/ui/badge";
import { createClient } from "@/lib/supabase/server";

/** Latest registrations (the full table with search and exports comes in Phase 7). */
export async function RecentRegistrations({ eventId }: { eventId: string }) {
  const t = await getTranslations("eventPage.recent");
  const ts = await getTranslations("registrationStatus");
  const format = await getFormatter();
  const supabase = await createClient();
  const { data: regs, count } = await supabase
    .from("registrations")
    .select("id, name, email, status, created_at", { count: "exact" })
    .eq("event_id", eventId)
    .order("created_at", { ascending: false })
    .limit(8);

  return (
    <section className="rounded-2xl border bg-card p-5 shadow-xs" aria-labelledby="recent-heading">
      <div className="flex items-baseline justify-between">
        <h2 id="recent-heading" className="font-semibold">{t("title")}</h2>
        <span className="text-sm text-muted-foreground">{t("total", { count: count ?? 0 })}</span>
      </div>
      {regs && regs.length ? (
        <ul className="mt-3 divide-y">
          {regs.map((r) => (
            <li key={r.id} className="flex items-center gap-3 py-2.5 text-sm">
              <div className="min-w-0 flex-1">
                <div className="truncate font-medium">{r.name}</div>
                <div className="truncate text-xs text-muted-foreground">{r.email}</div>
              </div>
              <Badge variant={r.status === "confirmed" ? "secondary" : "outline"}>{ts(r.status)}</Badge>
              <span className="hidden w-24 text-right text-xs text-muted-foreground sm:block">{format.relativeTime(new Date(r.created_at))}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-2 text-sm text-muted-foreground">{t("empty")}</p>
      )}
    </section>
  );
}
