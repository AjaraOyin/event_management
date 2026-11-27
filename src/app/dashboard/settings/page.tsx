import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { AccessDenied } from "@/components/dashboard/access-denied";
import { PageHeader } from "@/components/dashboard/page-header";
import { emailQuota } from "@/lib/email";
import { getAdminContext, requireStaff } from "@/lib/org/context";
import { SettingsForm } from "./settings-form";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("settings");
  return { title: t("title") };
}

export default async function SettingsPage() {
  await requireStaff("/dashboard/settings");
  const ctx = await getAdminContext();
  if (!ctx) return <AccessDenied />;

  const t = await getTranslations("settings");
  const quota = await emailQuota();
  const o = ctx.org;
  const labels = (v: unknown, fallback: string) => {
    const r = (v ?? {}) as Record<string, string>;
    return { en: r.en || fallback, fr: r.fr || fallback };
  };

  return (
    <>
      <PageHeader title={t("title")} description={t("description")} />
      <SettingsForm
        orgId={o.id}
        logoUrl={o.logo_url}
        quota={quota}
        timeZones={Intl.supportedValuesOf("timeZone")}
        initial={{
          name: o.name,
          primary_color: o.primary_color,
          timezone: o.timezone,
          default_locale: o.default_locale,
          default_registration_mode: o.default_registration_mode,
          allowed_email_domains: o.allowed_email_domains,
          require_event_approval: o.require_event_approval,
          is_public: o.is_public,
          group_label_singular: labels(o.group_label_singular, "Club"),
          group_label_plural: labels(o.group_label_plural, "Clubs"),
        }}
      />
    </>
  );
}
