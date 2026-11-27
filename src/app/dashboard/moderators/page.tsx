import type { Metadata } from "next";
import { MailPlus, Users } from "lucide-react";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { AccessDenied } from "@/components/dashboard/access-denied";
import { PageHeader } from "@/components/dashboard/page-header";
import { EmptyState } from "@/components/empty-state";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { getAdminContext, groupLabel, requireStaff } from "@/lib/org/context";
import { createClient } from "@/lib/supabase/server";
import { CsvInviteDialog } from "./csv-invite-dialog";
import { InviteDialog } from "./invite-dialog";
import { InviteRowActions } from "./invite-row-actions";
import { MemberRowActions } from "./member-row-actions";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("team");
  return { title: t("title") };
}

export default async function TeamPage() {
  await requireStaff("/dashboard/moderators");
  const ctx = await getAdminContext();
  if (!ctx) return <AccessDenied />;

  const t = await getTranslations("team");
  const td = await getTranslations("dashboard");
  const locale = await getLocale();
  const format = await getFormatter();
  const supabase = await createClient();

  const [{ data: members }, { data: groups }, { data: invites }, { data: owned }] = await Promise.all([
    supabase
      .from("memberships")
      .select("role, created_at, user:profiles!inner(id, full_name, email, avatar_url)")
      .eq("org_id", ctx.org.id)
      .order("role")
      .order("created_at"),
    supabase.from("groups").select("id, name, slug, archived_at, group_moderators(user_id)").eq("org_id", ctx.org.id).order("name"),
    supabase
      .from("invites")
      .select("id, email, full_name, role, expires_at, created_at, invite_groups(group:groups(name))")
      .eq("org_id", ctx.org.id)
      .is("accepted_at", null)
      .is("revoked_at", null)
      .order("created_at", { ascending: false }),
    supabase.from("events").select("owner_id").eq("org_id", ctx.org.id),
  ]);

  const groupsByUser = new Map<string, { id: string; name: string }[]>();
  for (const g of groups ?? []) {
    for (const gm of g.group_moderators) {
      groupsByUser.set(gm.user_id, [...(groupsByUser.get(gm.user_id) ?? []), { id: g.id, name: g.name }]);
    }
  }
  const ownedCount = new Map<string, number>();
  for (const e of owned ?? []) if (e.owner_id) ownedCount.set(e.owner_id, (ownedCount.get(e.owner_id) ?? 0) + 1);

  const activeGroups = (groups ?? []).filter((g) => !g.archived_at).map((g) => ({ id: g.id, name: g.name, slug: g.slug }));
  const staff = (members ?? []).map((m) => ({
    id: m.user.id,
    name: m.user.full_name || m.user.email.split("@")[0],
    email: m.user.email,
    avatarUrl: m.user.avatar_url,
    role: m.role,
  }));
  const label = groupLabel(ctx.org, locale);

  return (
    <>
      <PageHeader
        title={t("title")}
        description={t("description", { label: label.toLowerCase() })}
        actions={
          <>
            <CsvInviteDialog groups={activeGroups} />
            <InviteDialog groups={activeGroups} groupsLabel={label} />
          </>
        }
      />

      <section aria-labelledby="members-heading">
        <h2 id="members-heading" className="sr-only">{t("members")}</h2>
        <div className="overflow-hidden rounded-2xl border bg-card shadow-xs">
          <ul className="divide-y">
            {staff.map((m) => {
              const mine = groupsByUser.get(m.id) ?? [];
              return (
                <li key={m.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center">
                  <div className="flex min-w-0 flex-1 items-center gap-3">
                    <Avatar className="size-10">
                      {m.avatarUrl ? <AvatarImage src={m.avatarUrl} alt="" /> : null}
                      <AvatarFallback className="bg-primary/10 text-sm font-semibold text-primary">
                        {m.name.slice(0, 1).toUpperCase()}
                      </AvatarFallback>
                    </Avatar>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="truncate font-medium">{m.name}</span>
                        <Badge variant={m.role === "admin" ? "default" : "secondary"}>{td(`role.${m.role}`)}</Badge>
                        {m.id === ctx.user.id ? <span className="text-xs text-muted-foreground">{t("you")}</span> : null}
                      </div>
                      <div className="truncate text-sm text-muted-foreground">{m.email}</div>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 sm:max-w-sm sm:justify-end">
                    {mine.length ? (
                      mine.map((g) => <Badge key={g.id} variant="outline">{g.name}</Badge>)
                    ) : m.role === "moderator" ? (
                      <span className="text-xs text-muted-foreground">{t("noGroups", { label: label.toLowerCase() })}</span>
                    ) : null}
                  </div>
                  {m.id !== ctx.user.id ? (
                    <MemberRowActions
                      member={{ id: m.id, name: m.name, role: m.role }}
                      currentGroupIds={mine.map((g) => g.id)}
                      groups={activeGroups}
                      groupsLabel={label}
                      ownedEvents={ownedCount.get(m.id) ?? 0}
                      heirs={staff.filter((s) => s.id !== m.id).map((s) => ({ id: s.id, name: s.name, role: s.role }))}
                    />
                  ) : (
                    <div className="hidden w-9 sm:block" />
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      </section>

      <section aria-labelledby="invites-heading" className="mt-10">
        <h2 id="invites-heading" className="mb-4 text-sm font-semibold tracking-wide text-muted-foreground uppercase">
          {t("pendingInvites", { count: invites?.length ?? 0 })}
        </h2>
        {invites && invites.length > 0 ? (
          <div className="overflow-hidden rounded-2xl border bg-card shadow-xs">
            <ul className="divide-y">
              {invites.map((inv) => {
                const expired = new Date(inv.expires_at) < new Date();
                return (
                  <li key={inv.id} className="flex flex-col gap-2 p-4 sm:flex-row sm:items-center">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="truncate font-medium">{inv.full_name || inv.email}</span>
                        <Badge variant="secondary">{td(`role.${inv.role}`)}</Badge>
                        {expired ? <Badge variant="destructive">{t("expired")}</Badge> : null}
                      </div>
                      <div className="truncate text-sm text-muted-foreground">
                        {inv.full_name ? `${inv.email} · ` : ""}
                        {expired
                          ? t("expiredOn", { date: format.dateTime(new Date(inv.expires_at), { dateStyle: "medium" }) })
                          : t("expiresIn", { when: format.relativeTime(new Date(inv.expires_at)) })}
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {inv.invite_groups.map((ig, i) => (ig.group ? <Badge key={i} variant="outline">{ig.group.name}</Badge> : null))}
                    </div>
                    <InviteRowActions inviteId={inv.id} email={inv.email} />
                  </li>
                );
              })}
            </ul>
          </div>
        ) : (
          <EmptyState icon={MailPlus} title={t("noInvitesTitle")} body={t("noInvitesBody")} className="py-10" />
        )}
      </section>

      {staff.length <= 1 && !invites?.length ? (
        <p className="mt-6 flex items-center gap-2 text-sm text-muted-foreground">
          <Users className="size-4" /> {t("onlyYou")}
        </p>
      ) : null}
    </>
  );
}
