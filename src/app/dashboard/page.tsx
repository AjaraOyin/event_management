import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, CalendarClock, CalendarRange, CheckCircle2, Circle, History, MailPlus, Settings, Shapes, ShieldCheck } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { displayName } from "@/lib/auth/session";
import { managedEventsFilter, resolveManagedScope } from "@/lib/events/managed";
import { groupLabel, requireStaff } from "@/lib/org/context";
import { createClient } from "@/lib/supabase/server";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("dashboard");
  return { title: t("title") };
}

export default async function DashboardPage({ searchParams }: PageProps<"/dashboard">) {
  const ctx = await requireStaff("/dashboard");
  const { welcome } = await searchParams;
  const t = await getTranslations("dashboard");
  const locale = await getLocale();
  const supabase = await createClient();
  const isAdmin = ctx.role === "admin";

  // Published events are publicly readable, so restrict to events this user manages
  const scope = await resolveManagedScope(supabase, ctx.user.id, ctx.user.isPlatformAdmin);
  const managed = await managedEventsFilter(supabase, scope);
  const now = new Date().toISOString();
  const base = () => {
    const q = supabase.from("events").select("id", { count: "exact", head: true }).eq("org_id", ctx.org.id).neq("status", "cancelled");
    return managed ? q.or(managed) : q;
  };
  const count = async (build: (q: ReturnType<typeof base>) => ReturnType<typeof base>) => (await build(base())).count ?? 0;

  const [upcoming, ongoing, past, myGroups, setup] = await Promise.all([
    count((q) => q.gt("starts_at", now)),
    count((q) => q.lte("starts_at", now).gte("ends_at", now)),
    count((q) => q.lt("ends_at", now)),
    supabase
      .from("group_moderators")
      .select("group:groups!inner(id, name, color, org_id)")
      .eq("user_id", ctx.user.id)
      .eq("group.org_id", ctx.org.id),
    isAdmin
      ? Promise.all([
          supabase.from("groups").select("id", { count: "exact", head: true }).eq("org_id", ctx.org.id),
          supabase.from("memberships").select("id", { count: "exact", head: true }).eq("org_id", ctx.org.id).eq("role", "moderator"),
          supabase.from("invites").select("id", { count: "exact", head: true }).eq("org_id", ctx.org.id).is("accepted_at", null).is("revoked_at", null),
        ])
      : null,
  ]);

  const stats = [
    { label: t("stats.upcoming"), value: upcoming, icon: CalendarRange },
    { label: t("stats.ongoing"), value: ongoing, icon: CalendarClock },
    { label: t("stats.past"), value: past, icon: History },
  ];
  const label = groupLabel(ctx.org, locale);
  const groups = (myGroups.data ?? []).map((r) => r.group);

  const checklist = setup
    ? [
        { done: Boolean(ctx.org.logo_url), label: t("setup.branding"), href: "/dashboard/settings" },
        { done: (setup[0].count ?? 0) > 0, label: t("setup.groups", { label: label.toLowerCase() }), href: "/dashboard/groups" },
        { done: (setup[1].count ?? 0) + (setup[2].count ?? 0) > 0, label: t("setup.moderators"), href: "/dashboard/moderators" },
      ]
    : [];

  return (
    <>
      {welcome ? (
        <div className="mb-6 rounded-2xl border border-primary/30 bg-primary/5 p-4 text-sm">
          {t("welcomeNew", { org: ctx.org.name })}
        </div>
      ) : null}

      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{t("welcome", { name: displayName(ctx.user) })}</h1>
        <Badge variant={isAdmin ? "default" : "secondary"}>{t(`role.${ctx.role}`)}</Badge>
        {ctx.user.isPlatformAdmin ? <Badge variant="outline" className="gap-1"><ShieldCheck className="size-3.5" /> {t("platformAdmin")}</Badge> : null}
      </div>
      <p className="mt-1 text-muted-foreground">{ctx.org.name}</p>

      <section className="mt-8 grid gap-4 sm:grid-cols-3" aria-label={t("statsLabel")}>
        {stats.map(({ label: l, value, icon: Icon }) => (
          <div key={l} className="rounded-2xl border bg-card p-5 shadow-xs">
            <div className="flex items-center justify-between text-sm text-muted-foreground">
              {l}
              <Icon className="size-4" aria-hidden="true" />
            </div>
            <div className="mt-2 text-3xl font-bold tabular-nums">{value}</div>
          </div>
        ))}
      </section>

      <div className="mt-8 grid gap-6 lg:grid-cols-2">
        {isAdmin ? (
          <section className="rounded-2xl border bg-card p-5 shadow-xs" aria-labelledby="setup-heading">
            <h2 id="setup-heading" className="font-semibold">{t("setup.title")}</h2>
            <ul className="mt-4 space-y-1">
              {checklist.map((item) => (
                <li key={item.href}>
                  <Link href={item.href} className="group flex items-center gap-3 rounded-lg px-2 py-2 hover:bg-muted">
                    {item.done ? <CheckCircle2 className="size-5 text-primary" /> : <Circle className="size-5 text-muted-foreground" />}
                    <span className={item.done ? "text-muted-foreground line-through" : ""}>{item.label}</span>
                    <ArrowRight className="ml-auto size-4 opacity-0 transition group-hover:opacity-100" />
                  </Link>
                </li>
              ))}
            </ul>
            <div className="mt-4 flex flex-wrap gap-2">
              <Button asChild size="sm"><Link href="/dashboard/moderators"><MailPlus className="size-4" /> {t("quick.invite")}</Link></Button>
              <Button asChild size="sm" variant="outline"><Link href="/dashboard/groups"><Shapes className="size-4" /> {t("quick.groups", { label })}</Link></Button>
              <Button asChild size="sm" variant="outline"><Link href="/dashboard/settings"><Settings className="size-4" /> {t("quick.settings")}</Link></Button>
            </div>
          </section>
        ) : null}

        <section className="rounded-2xl border bg-card p-5 shadow-xs" aria-labelledby="my-groups-heading">
          <h2 id="my-groups-heading" className="font-semibold">{t("myGroups", { label })}</h2>
          {groups.length ? (
            <ul className="mt-4 flex flex-wrap gap-2">
              {groups.map((g) => (
                <li key={g.id} className="flex items-center gap-2 rounded-full border px-3 py-1.5 text-sm">
                  <span className="size-2.5 rounded-full" style={{ backgroundColor: g.color ?? "var(--primary)" }} aria-hidden="true" />
                  {g.name}
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-2 text-sm text-muted-foreground">
              {isAdmin ? t("noMyGroupsAdmin", { label: label.toLowerCase() }) : t("noMyGroups", { label: label.toLowerCase() })}
            </p>
          )}
        </section>
      </div>
    </>
  );
}
