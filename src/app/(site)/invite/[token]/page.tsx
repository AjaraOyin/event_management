import type { Metadata } from "next";
import Link from "next/link";
import { CalendarX, Clock, MailWarning, PartyPopper, ShieldX } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { EmptyState } from "@/components/empty-state";
import { OrgAvatar } from "@/components/org-avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { lookupInvite } from "@/features/team/lookup";
import { getCurrentUser } from "@/lib/auth/session";
import { brandAttrs } from "@/lib/brand";
import { AcceptInviteButton, SignOutAndSwitch } from "./accept-button";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("acceptInvite");
  return { title: t("metaTitle"), robots: { index: false } };
}

export default async function InvitePage({ params }: PageProps<"/invite/[token]">) {
  const { token } = await params;
  const t = await getTranslations("acceptInvite");
  const td = await getTranslations("dashboard.role");
  const [result, user] = await Promise.all([lookupInvite(token), getCurrentUser()]);

  const wrap = (node: React.ReactNode) => <div className="mx-auto w-full max-w-lg px-4 py-12 sm:py-20">{node}</div>;

  if (result.state === "notFound") {
    return wrap(<EmptyState heading="h1" icon={ShieldX} title={t("notFoundTitle")} body={t("notFoundBody")} />);
  }
  const { invite } = result;
  if (result.state === "revoked") return wrap(<EmptyState heading="h1" icon={CalendarX} title={t("revokedTitle")} body={t("revokedBody", { org: invite.org.name })} />);
  if (result.state === "expired") return wrap(<EmptyState heading="h1" icon={Clock} title={t("expiredTitle")} body={t("expiredBody", { org: invite.org.name })} />);
  if (result.state === "accepted") {
    const mine = user && invite.acceptedBy === user.id;
    return wrap(
      <EmptyState
        heading="h1"
        icon={PartyPopper}
        title={t("acceptedTitle")}
        body={mine ? t("acceptedMine", { org: invite.org.name }) : t("acceptedOther")}
        action={mine ? <Button asChild><Link href="/dashboard">{t("goToDashboard")}</Link></Button> : undefined}
      />,
    );
  }

  const nextPath = `/invite/${token}`;
  const loginUrl = `/login?next=${encodeURIComponent(nextPath)}&email=${encodeURIComponent(invite.email)}`;
  const emailMatches = user && user.email.toLowerCase() === invite.email.toLowerCase();

  return wrap(
    <div className="overflow-hidden rounded-2xl border bg-card shadow-sm" {...brandAttrs(invite.org.primary_color)}>
      <div className="h-2 bg-primary" />
      <div className="p-6 sm:p-8">
        <OrgAvatar name={invite.org.name} logoUrl={invite.org.logo_url} color={invite.org.primary_color} className="size-14" />
        <h1 className="mt-5 text-2xl font-bold tracking-tight">{t("title", { org: invite.org.name })}</h1>
        <p className="mt-2 text-muted-foreground">
          {invite.inviterName
            ? t("bodyWithInviter", { inviter: invite.inviterName, role: td(invite.role).toLowerCase() })
            : t("body", { role: td(invite.role).toLowerCase() })}
        </p>

        {invite.groupNames.length ? (
          <div className="mt-4 flex flex-wrap gap-1.5">
            {invite.groupNames.map((g) => <Badge key={g} variant="secondary">{g}</Badge>)}
          </div>
        ) : null}

        <p className="mt-6 text-sm text-muted-foreground">{t("forEmail", { email: invite.email })}</p>

        <div className="mt-4">
          {!user ? (
            <Button asChild className="h-11 w-full">
              <Link href={loginUrl}>
                {t("signInToAccept")}
              </Link>
            </Button>
          ) : emailMatches ? (
            <AcceptInviteButton token={token} />
          ) : (
            <div className="space-y-3">
              <div className="flex gap-2 rounded-lg bg-muted p-3 text-sm">
                <MailWarning className="mt-0.5 size-4 shrink-0" />
                <span>{t("wrongAccount", { current: user.email, invited: invite.email })}</span>
              </div>
              <SignOutAndSwitch loginUrl={loginUrl} />
            </div>
          )}
        </div>
      </div>
    </div>,
  );
}
