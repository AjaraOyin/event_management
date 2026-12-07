import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { MailCheck } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { registrationFromToken, registrationLinks } from "@/lib/tickets.server";
import { TokenActionButton } from "../../token-action-button";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("confirmRegistration");
  return { title: t("title"), robots: { index: false } };
}

/** Landing for the "confirm your email" link. Confirms on click, never on GET (link scanners). */
export default async function ConfirmPage({ params }: PageProps<"/e/[slug]/confirm/[token]">) {
  const { slug, token } = await params;
  const reg = await registrationFromToken("confirm", token);
  if (!reg || reg.event.slug !== slug) notFound();
  if (reg.status !== "pending_verification") redirect(new URL(registrationLinks(slug, reg).ticket).pathname);

  const t = await getTranslations("confirmRegistration");
  return (
    <div className="mx-auto w-full max-w-md px-4 py-16 text-center">
      <div className="mx-auto mb-5 flex size-14 items-center justify-center rounded-2xl bg-primary/10 text-primary"><MailCheck className="size-7" /></div>
      <h1 className="text-2xl font-bold tracking-tight">{t("title")}</h1>
      <p className="mt-2 text-muted-foreground">{t("body", { event: reg.event.title, email: reg.email })}</p>
      <div className="mt-6"><TokenActionButton kind="confirm" token={token} label={t("button")} /></div>
      <Link href={`/e/${slug}`} className="mt-4 inline-block text-sm text-muted-foreground underline-offset-4 hover:underline">{t("back")}</Link>
    </div>
  );
}
