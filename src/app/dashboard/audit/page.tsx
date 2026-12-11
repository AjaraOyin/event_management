import type { Metadata } from "next";
import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { AccessDenied } from "@/components/dashboard/access-denied";
import { PageHeader } from "@/components/dashboard/page-header";
import { Button } from "@/components/ui/button";
import { actionKey, AUDIT_CATEGORIES, categoryFilter, describeAudit, isAuditCategory, lookupIds } from "@/features/audit/describe";
import { formatEventStart } from "@/lib/dates";
import { getAdminContext, requireStaff } from "@/lib/org/context";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("audit");
  return { title: t("title") };
}

const PAGE_SIZE = 50;
const selectClass = "h-9 rounded-md border bg-background px-2.5 text-sm shadow-xs focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none";

export default async function AuditPage({ searchParams }: PageProps<"/dashboard/audit">) {
  await requireStaff("/dashboard/audit");
  const ctx = await getAdminContext();
  if (!ctx) return <AccessDenied />;

  const sp = await searchParams;
  const category = isAuditCategory(sp.category) ? sp.category : null;
  const actor = typeof sp.actor === "string" && /^[0-9a-f-]{36}$/i.test(sp.actor) ? sp.actor : null;
  const before = typeof sp.before === "string" && /^\d{1,18}$/.test(sp.before) ? sp.before : null;

  // RLS: only admins of the org (or the platform owner) can read its log
  const supabase = await createClient();
  let q = supabase
    .from("audit_log")
    .select("id, actor_id, action, entity_type, entity_id, metadata, created_at")
    .eq("org_id", ctx.org.id)
    .order("id", { ascending: false })
    .limit(PAGE_SIZE + 1);
  if (category) q = q.or(categoryFilter(category));
  if (actor) q = q.eq("actor_id", actor);
  if (before) q = q.lt("id", Number(before));
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  const entries = (data ?? []).slice(0, PAGE_SIZE);
  const nextCursor = (data?.length ?? 0) > PAGE_SIZE ? entries[entries.length - 1].id : null;

  // Names for actors and targets. Former members and the platform owner aren't
  // visible through RLS, so this read uses the service role (admin already checked).
  const admin = createAdminClient();
  const ids = lookupIds(entries);
  const [people, events, groups, staff] = await Promise.all([
    ids.people.length ? admin.from("profiles").select("id, full_name, email").in("id", ids.people) : { data: [] },
    ids.events.length ? admin.from("events").select("id, title").eq("org_id", ctx.org.id).in("id", ids.events) : { data: [] },
    ids.groups.length ? admin.from("groups").select("id, name").eq("org_id", ctx.org.id).in("id", ids.groups) : { data: [] },
    admin.from("memberships").select("user_id, profile:profiles!inner(full_name, email)").eq("org_id", ctx.org.id),
  ]);
  const lookups = {
    people: new Map((people.data ?? []).map((p) => [p.id, p.full_name || p.email])),
    events: new Map((events.data ?? []).map((e) => [e.id, e.title])),
    groups: new Map((groups.data ?? []).map((g) => [g.id, g.name])),
  };
  const staffOptions = (staff.data ?? [])
    .map((m) => ({ id: m.user_id, name: m.profile.full_name || m.profile.email }))
    .sort((a, b) => a.name.localeCompare(b.name));

  const t = await getTranslations("audit");
  const locale = await getLocale();
  const qs = (extra: Record<string, string | null>) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries({ category, actor, ...extra })) if (v) p.set(k, v);
    const s = p.toString();
    return s ? `/dashboard/audit?${s}` : "/dashboard/audit";
  };

  return (
    <>
      <PageHeader title={t("title")} description={t("description")} />

      <form method="get" className="mb-4 flex flex-wrap items-end gap-3">
        <label className="grid gap-1 text-sm">
          <span className="font-medium">{t("filterCategory")}</span>
          <select name="category" defaultValue={category ?? ""} className={selectClass}>
            <option value="">{t("all")}</option>
            {Object.keys(AUDIT_CATEGORIES).map((c) => <option key={c} value={c}>{t(`category.${c as keyof typeof AUDIT_CATEGORIES}`)}</option>)}
          </select>
        </label>
        <label className="grid gap-1 text-sm">
          <span className="font-medium">{t("filterActor")}</span>
          <select name="actor" defaultValue={actor ?? ""} className={selectClass}>
            <option value="">{t("everyone")}</option>
            {staffOptions.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </label>
        <Button type="submit" variant="secondary">{t("apply")}</Button>
        {category || actor ? <Button asChild variant="ghost"><Link href="/dashboard/audit">{t("clear")}</Link></Button> : null}
      </form>

      {entries.length ? (
        <div className="overflow-x-auto rounded-xl border bg-card" tabIndex={0} role="region" aria-label={t("title")}>
          <table className="w-full text-sm">
            <thead className="text-left text-muted-foreground">
              <tr className="border-b">
                <th scope="col" className="px-4 py-2.5 font-medium whitespace-nowrap">{t("colWhen")}</th>
                <th scope="col" className="px-3 py-2.5 font-medium">{t("colWho")}</th>
                <th scope="col" className="px-3 py-2.5 font-medium">{t("colWhat")}</th>
                <th scope="col" className="px-4 py-2.5 font-medium">{t("colDetails")}</th>
              </tr>
            </thead>
            <tbody>
              {entries.map((e) => {
                const d = describeAudit(e, lookups);
                const key = actionKey(e.action);
                const label = t.has(`actions.${key}` as "actions.events_update") ? t(`actions.${key}` as "actions.events_update") : e.action;
                return (
                  <tr key={e.id} className="border-t align-top first:border-t-0">
                    <td className="px-4 py-2.5 whitespace-nowrap text-muted-foreground">
                      <time dateTime={e.created_at}>{formatEventStart(e.created_at, ctx.org.timezone, locale)}</time>
                    </td>
                    <td className="px-3 py-2.5">{e.actor_id ? lookups.people.get(e.actor_id) ?? t("formerMember") : <span className="text-muted-foreground">{t("system")}</span>}</td>
                    <td className="px-3 py-2.5">
                      <span className="font-medium">{label}</span>
                      {d.target ? (
                        <span className="block max-w-xs truncate text-muted-foreground">
                          {d.href ? <Link href={d.href} className="hover:underline">{d.target}</Link> : d.target}
                        </span>
                      ) : null}
                    </td>
                    <td className="px-4 py-2.5 text-muted-foreground">
                      {d.changes.length ? (
                        <details>
                          <summary className="cursor-pointer hover:text-foreground">{t("changedFields", { fields: d.changes.slice(0, 3).map((c) => c.field).join(", ") + (d.changes.length > 3 ? ", …" : "") })}</summary>
                          <dl className="mt-1.5 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs">
                            {d.changes.map((c) => (
                              <div key={c.field} className="contents">
                                <dt className="font-mono">{c.field}</dt>
                                <dd className="break-all"><span className="line-through decoration-muted-foreground/60">{c.from}</span> → <span className="text-foreground">{c.to}</span></dd>
                              </div>
                            ))}
                          </dl>
                        </details>
                      ) : d.extras.length ? <span className="text-xs">{d.extras.join(" · ")}</span> : null}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="rounded-xl border bg-card p-10 text-center text-sm text-muted-foreground">{t("empty")}</p>
      )}

      <div className="mt-4 flex justify-between gap-2">
        {before ? <Button asChild variant="outline"><Link href={qs({})}>{t("newest")}</Link></Button> : <span />}
        {nextCursor ? <Button asChild variant="outline"><Link href={qs({ before: String(nextCursor) })}>{t("older")}</Link></Button> : null}
      </div>
    </>
  );
}
