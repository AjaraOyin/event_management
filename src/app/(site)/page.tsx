import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowRight, Building2 } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { EmptyState } from "@/components/empty-state";
import { OrgAvatar } from "@/components/org-avatar";
import { createClient } from "@/lib/supabase/server";
import { serverEnv } from "@/lib/env.server";

export default async function HomePage() {
  const single = serverEnv().SINGLE_ORG_SLUG;
  if (single) redirect(`/o/${single}`);

  const t = await getTranslations("home");
  const supabase = await createClient();
  const { data: orgs } = await supabase
    .from("organizations")
    .select("id, name, slug, logo_url, primary_color")
    .eq("is_public", true)
    .order("name");

  return (
    <div className="mx-auto w-full max-w-6xl px-4 pb-20 sm:px-6">
      <section className="relative overflow-hidden py-16 sm:py-24">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 left-1/2 h-72 w-[42rem] -translate-x-1/2 rounded-full bg-primary/15 blur-3xl"
        />
        <div className="relative max-w-2xl">
          <p className="text-sm font-semibold text-primary">{t("eyebrow")}</p>
          <h1 className="mt-3 text-4xl font-bold tracking-tight sm:text-5xl">{t("title")}</h1>
          <p className="mt-5 text-lg text-muted-foreground">{t("subtitle")}</p>
        </div>
      </section>

      <section aria-labelledby="orgs-heading">
        <h2 id="orgs-heading" className="mb-5 text-sm font-semibold tracking-wide text-muted-foreground uppercase">
          {t("orgsHeading")}
        </h2>
        {orgs && orgs.length > 0 ? (
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {orgs.map((org) => (
              <li key={org.id}>
                <Link
                  href={`/o/${org.slug}`}
                  className="group flex items-center gap-4 rounded-2xl border bg-card p-5 shadow-xs transition hover:-translate-y-0.5 hover:shadow-md focus-visible:outline-2 focus-visible:outline-offset-2"
                >
                  <OrgAvatar name={org.name} logoUrl={org.logo_url} color={org.primary_color} />
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-semibold">{org.name}</div>
                    <div className="text-sm text-muted-foreground">{t("viewEvents")}</div>
                  </div>
                  <ArrowRight className="size-4 text-muted-foreground transition group-hover:translate-x-0.5 group-hover:text-foreground" />
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState icon={Building2} title={t("emptyTitle")} body={t("emptyBody")} />
        )}
      </section>
    </div>
  );
}
