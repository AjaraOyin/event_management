import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CalendarX2, CheckCircle2 } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { formatEventStart } from "@/lib/dates";
import { registrationFromToken } from "@/lib/tickets.server";
import { TokenActionButton } from "../../token-action-button";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("cancelRegistration");
  return { title: t("title"), robots: { index: false } };
}

export default async function CancelRegistrationPage({ params }: PageProps<"/e/[slug]/cancel/[token]">) {
  const { slug, token } = await params;
  const reg = await registrationFromToken("cancel", token);
  const t = await getTranslations("cancelRegistration");

  // cancelling bumps token_version, so the old link no longer verifies afterwards
  if (!reg) {
    return (
      <div className="mx-auto w-full max-w-md px-4 py-16 text-center">
        <div className="mx-auto mb-5 flex size-14 items-center justify-center rounded-2xl bg-muted"><CheckCircle2 className="size-7" /></div>
        <h1 className="text-2xl font-bold tracking-tight">{t("doneOrInvalidTitle")}</h1>
        <p className="mt-2 text-muted-foreground">{t("doneOrInvalidBody")}</p>
        <Link href={`/e/${slug}`} className="mt-6 inline-block text-sm text-primary underline-offset-4 hover:underline">{t("back")}</Link>
      </div>
    );
  }
  if (reg.event.slug !== slug) notFound();
  const locale = await getLocale();

  return (
    <div className="mx-auto w-full max-w-md px-4 py-16 text-center">
      <div className="mx-auto mb-5 flex size-14 items-center justify-center rounded-2xl bg-red-100 text-red-700 dark:bg-red-500/15 dark:text-red-300"><CalendarX2 className="size-7" /></div>
      <h1 className="text-2xl font-bold tracking-tight">{t("title")}</h1>
      <p className="mt-2 text-muted-foreground">
        {t("body", { event: reg.event.title, when: formatEventStart(reg.event.starts_at, reg.event.timezone, locale), name: reg.name })}
      </p>
      {reg.status === "confirmed" ? <p className="mt-2 text-sm text-muted-foreground">{t("seatReleased")}</p> : null}
      <div className="mt-6"><TokenActionButton kind="cancel" token={token} label={t("button")} destructive /></div>
      <Link href={`/e/${slug}`} className="mt-4 inline-block text-sm text-muted-foreground underline-offset-4 hover:underline">{t("keep")}</Link>
    </div>
  );
}
