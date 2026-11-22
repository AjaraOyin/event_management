import type { Metadata } from "next";
import Link from "next/link";
import { CalendarClock, CalendarRange, History, ShieldCheck, Sparkles } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { EmptyState } from "@/components/empty-state";
import { OrgAvatar } from "@/components/org-avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { displayName, getStaffMemberships, requireUser } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { managedEventsFilter, resolveManagedScope } from "@/lib/events/managed";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("dashboard");
  return { title: t("title") };
}

// Phase 1: role-aware overview. Phase 2 adds the sidebar, groups, moderators.
export default async function DashboardPage() {
  const user = await requireUser("/dashboard");
  const memberships = await getStaffMemberships();
  const t = await getTranslations("dashboard");

  if (memberships.length === 0 && !user.isPlatformAdmin) {
    return (
      <div className="mx-auto w-full max-w-3xl px-4 py-16 sm:px-6">
        <EmptyState
          icon={Sparkles}
          title={t("notStaffTitle")}
          body={t("notStaffBody")}
          action={<Button asChild><Link href="/">{t("browseEvents")}</Link></Button>}
        />
      </div>
    );
  }

  // Published events are publicly readable, so restrict to events this user manages
  const supabase = await createClient();
  const scope = await resolveManagedScope(supabase, user.id, user.isPlatformAdmin);
  const managed = await managedEventsFilter(supabase, scope);
  const now = new Date().toISOString();
  const base = () => {
    const q = supabase.from("events").select("id", { count: "exact", head: true }).neq("status", "cancelled");
    return managed ? q.or(managed) : q;
  };
  const count = async (build: (q: ReturnType<typeof base>) => ReturnType<typeof base>) => (await build(base())).count ?? 0;
  const [upcoming, ongoing, past] = await Promise.all([
    count((q) => q.gt("starts_at", now)),
    count((q) => q.lte("starts_at", now).gte("ends_at", now)),
    count((q) => q.lt("ends_at", now)),
  ]);

  const stats = [
    { label: t("stats.upcoming"), value: upcoming, icon: CalendarRange },
    { label: t("stats.ongoing"), value: ongoing, icon: CalendarClock },
    { label: t("stats.past"), value: past, icon: History },
  ];

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-10 sm:px-6">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{t("welcome", { name: displayName(user) })}</h1>
        {user.isPlatformAdmin ? (
          <Badge variant="outline" className="gap-1"><ShieldCheck className="size-3.5" /> {t("platformAdmin")}</Badge>
        ) : null}
      </div>

      <section className="mt-8 grid gap-4 sm:grid-cols-3" aria-label={t("title")}>
        {stats.map(({ label, value, icon: Icon }) => (
          <div key={label} className="rounded-2xl border bg-card p-5 shadow-xs">
            <div className="flex items-center justify-between text-sm text-muted-foreground">
              {label}
              <Icon className="size-4" aria-hidden="true" />
            </div>
            <div className="mt-2 text-3xl font-bold tabular-nums">{value}</div>
          </div>
        ))}
      </section>

      <section className="mt-10">
        <h2 className="mb-4 text-sm font-semibold tracking-wide text-muted-foreground uppercase">{t("yourOrgs")}</h2>
        <ul className="grid gap-4 sm:grid-cols-2">
          {memberships.map(({ org, role }) => (
            <li key={org.id} className="flex items-center gap-4 rounded-2xl border bg-card p-5 shadow-xs">
              <OrgAvatar name={org.name} logoUrl={org.logo_url} color={org.primary_color} />
              <div className="min-w-0 flex-1">
                <Link href={`/o/${org.slug}`} className="truncate font-semibold hover:underline">{org.name}</Link>
                <div className="mt-1"><Badge variant={role === "admin" ? "default" : "secondary"}>{t(`role.${role}`)}</Badge></div>
              </div>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
