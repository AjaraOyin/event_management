import type { Metadata } from "next";
import { Shapes } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { AccessDenied } from "@/components/dashboard/access-denied";
import { PageHeader } from "@/components/dashboard/page-header";
import { EmptyState } from "@/components/empty-state";
import { Badge } from "@/components/ui/badge";
import { getAdminContext, groupLabel, requireStaff } from "@/lib/org/context";
import { createClient } from "@/lib/supabase/server";
import { GroupDialog } from "./group-dialog";
import { GroupActions } from "./group-actions";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("groups");
  return { title: t("title") };
}

export default async function GroupsPage() {
  await requireStaff("/dashboard/groups");
  const ctx = await getAdminContext();
  if (!ctx) return <AccessDenied />;

  const t = await getTranslations("groups");
  const locale = await getLocale();
  const label = groupLabel(ctx.org, locale);
  const labelOne = groupLabel(ctx.org, locale, false);

  const supabase = await createClient();
  const { data: groups } = await supabase
    .from("groups")
    .select("id, name, slug, description, color, archived_at, group_moderators(count), events(count)")
    .eq("org_id", ctx.org.id)
    .order("archived_at", { nullsFirst: true })
    .order("name");

  return (
    <>
      <PageHeader
        title={label}
        description={t("description", { label: label.toLowerCase() })}
        actions={<GroupDialog mode="create" labelOne={labelOne} />}
      />

      {groups && groups.length > 0 ? (
        <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {groups.map((g) => {
            const mods = g.group_moderators[0]?.count ?? 0;
            const events = g.events[0]?.count ?? 0;
            return (
              <li
                key={g.id}
                className="flex flex-col rounded-2xl border bg-card p-5 shadow-xs data-[archived=true]:opacity-60"
                data-archived={Boolean(g.archived_at)}
              >
                <div className="flex items-start gap-3">
                  <span
                    aria-hidden="true"
                    className="mt-1 size-3 shrink-0 rounded-full"
                    style={{ backgroundColor: g.color ?? "var(--primary)" }}
                  />
                  <div className="min-w-0 flex-1">
                    <h2 className="truncate font-semibold">{g.name}</h2>
                    <p className="text-xs text-muted-foreground">/{g.slug}</p>
                  </div>
                  <GroupActions
                    group={{ id: g.id, name: g.name, slug: g.slug, description: g.description, color: g.color, archived: Boolean(g.archived_at) }}
                    eventCount={events}
                    labelOne={labelOne}
                  />
                </div>
                {g.description ? <p className="mt-3 line-clamp-2 text-sm text-muted-foreground">{g.description}</p> : null}
                <div className="mt-auto flex flex-wrap gap-2 pt-4 text-xs">
                  <Badge variant="secondary">{t("moderatorCount", { count: mods })}</Badge>
                  <Badge variant="secondary">{t("eventCount", { count: events })}</Badge>
                  {g.archived_at ? <Badge variant="outline">{t("archived")}</Badge> : null}
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        <EmptyState
          icon={Shapes}
          title={t("emptyTitle", { label: label.toLowerCase() })}
          body={t("emptyBody", { label: labelOne.toLowerCase() })}
          action={<GroupDialog mode="create" labelOne={labelOne} />}
        />
      )}
    </>
  );
}
