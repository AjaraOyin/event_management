import type { Metadata } from "next";
import { serverEnv } from "@/lib/env.server";
import Link from "next/link";
import { Shapes } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/dashboard/page-header";
import { EmptyState } from "@/components/empty-state";
import { Button } from "@/components/ui/button";
import { eventGroupsFor } from "@/features/events/access";
import { newEventDefaults } from "@/features/events/form-defaults";
import { groupLabel, requireStaff } from "@/lib/org/context";
import { EventForm } from "../event-form";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("eventForm");
  return { title: t("newTitle") };
}

export default async function NewEventPage({ searchParams }: PageProps<"/dashboard/events/new">) {
  const ctx = await requireStaff("/dashboard/events/new");
  const t = await getTranslations("eventForm");
  const locale = (await getLocale()) as "en" | "fr";
  const groups = await eventGroupsFor(ctx);
  const { group } = await searchParams;

  if (groups.length === 0) {
    const label = groupLabel(ctx.org, locale, false).toLowerCase();
    return (
      <EmptyState
        icon={Shapes}
        title={t("noGroupsTitle")}
        body={ctx.role === "admin" ? t("noGroupsAdmin", { label }) : t("noGroupsModerator", { label })}
        action={ctx.role === "admin" ? <Button asChild><Link href="/dashboard/groups">{t("createGroup", { label })}</Link></Button> : undefined}
      />
    );
  }

  const preselected = typeof group === "string" && groups.some((g) => g.id === group) ? group : groups.length === 1 ? groups[0].id : undefined;

  return (
    <>
      <PageHeader title={t("newTitle")} description={t("newDescription")} />
      <EventForm
        aiEnabled={Boolean(serverEnv().GEMINI_API_KEY)}
        mode="create"
        orgId={ctx.org.id}
        groups={groups}
        timeZones={Intl.supportedValuesOf("timeZone")}
        defaults={newEventDefaults(ctx.org, preselected, locale)}
        requiresApproval={ctx.org.require_event_approval && ctx.role !== "admin"}
      />
    </>
  );
}
