import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { AccessDenied } from "@/components/dashboard/access-denied";
import { PageHeader } from "@/components/dashboard/page-header";
import { OrgAvatar } from "@/components/org-avatar";
import { Badge } from "@/components/ui/badge";
import { requireUser } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { CreateOrgForm } from "./create-org-form";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("platform");
  return { title: t("title") };
}

export default async function PlatformPage() {
  const user = await requireUser("/dashboard/platform");
  if (!user.isPlatformAdmin) return <AccessDenied />;

  const t = await getTranslations("platform");
  const supabase = await createClient();
  const { data: orgs } = await supabase
    .from("organizations")
    .select("id, name, slug, logo_url, primary_color, is_public, memberships(count), events(count)")
    .order("created_at", { ascending: false });

  return (
    <>
      <PageHeader title={t("title")} description={t("description")} />
      <div className="grid gap-8 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <section aria-labelledby="orgs-heading">
          <h2 id="orgs-heading" className="mb-4 text-sm font-semibold tracking-wide text-muted-foreground uppercase">
            {t("orgs", { count: orgs?.length ?? 0 })}
          </h2>
          <ul className="divide-y overflow-hidden rounded-2xl border bg-card shadow-xs">
            {(orgs ?? []).map((o) => (
              <li key={o.id} className="flex items-center gap-3 p-4">
                <OrgAvatar name={o.name} logoUrl={o.logo_url} color={o.primary_color} className="size-10" />
                <div className="min-w-0 flex-1">
                  <Link href={`/o/${o.slug}`} className="truncate font-medium hover:underline">{o.name}</Link>
                  <div className="text-xs text-muted-foreground">
                    {t("stats", { staff: o.memberships[0]?.count ?? 0, events: o.events[0]?.count ?? 0 })}
                  </div>
                </div>
                {!o.is_public ? <Badge variant="outline">{t("private")}</Badge> : null}
              </li>
            ))}
          </ul>
        </section>
        <section aria-labelledby="create-heading">
          <h2 id="create-heading" className="mb-4 text-sm font-semibold tracking-wide text-muted-foreground uppercase">{t("createTitle")}</h2>
          <CreateOrgForm timeZones={Intl.supportedValuesOf("timeZone")} />
        </section>
      </div>
    </>
  );
}
