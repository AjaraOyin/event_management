import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Clock, MessageSquareOff } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { feedbackOpen } from "@/features/cron/windows";
import { formatEventStart } from "@/lib/dates";
import { createAdminClient } from "@/lib/supabase/admin";
import { registrationFromToken } from "@/lib/tickets.server";
import { FeedbackForm } from "./feedback-form";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("feedback");
  return { title: t("title"), robots: { index: false } };
}

function Notice({ icon: Icon, title, body, slug, back }: { icon: typeof Clock; title: string; body: string; slug: string; back: string }) {
  return (
    <div className="mx-auto w-full max-w-md px-4 py-16 text-center">
      <div className="mx-auto mb-5 flex size-14 items-center justify-center rounded-2xl bg-muted"><Icon className="size-7" /></div>
      <h1 className="text-2xl font-bold tracking-tight">{title}</h1>
      <p className="mt-2 text-muted-foreground">{body}</p>
      <Link href={`/e/${slug}`} className="mt-6 inline-block text-sm text-primary underline-offset-4 hover:underline">{back}</Link>
    </div>
  );
}

export default async function FeedbackPage({ params, searchParams }: PageProps<"/e/[slug]/feedback/[token]">) {
  const { slug, token } = await params;
  const t = await getTranslations("feedback");
  const reg = await registrationFromToken("feedback", token);

  if (!reg || reg.status !== "confirmed" || reg.event.status === "cancelled") {
    return <Notice icon={MessageSquareOff} title={t("invalidTitle")} body={t("invalidBody")} slug={slug} back={t("back")} />;
  }
  if (reg.event.slug !== slug) notFound();

  const now = new Date();
  if (!feedbackOpen(reg.event.starts_at, reg.event.ends_at, now)) {
    const notYet = Date.parse(reg.event.starts_at) > now.getTime();
    return <Notice icon={Clock} title={t(notYet ? "notYetTitle" : "closedTitle")} body={t(notYet ? "notYetBody" : "closedBody")} slug={slug} back={t("back")} />;
  }

  const { data: existing } = await createAdminClient().from("feedback").select("rating, comment").eq("registration_id", reg.id).maybeSingle();
  const fromEmail = Number((await searchParams).rating);
  const initialRating = existing?.rating ?? (Number.isInteger(fromEmail) && fromEmail >= 1 && fromEmail <= 5 ? fromEmail : 0);
  const locale = await getLocale();

  return (
    <div className="mx-auto w-full max-w-lg px-4 py-12 sm:py-16">
      <p className="text-sm font-medium text-muted-foreground">{reg.event.org.name}</p>
      <h1 className="mt-1 text-2xl font-bold tracking-tight text-balance">{t("heading", { event: reg.event.title })}</h1>
      <p className="mt-1 text-sm text-muted-foreground">{formatEventStart(reg.event.starts_at, reg.event.timezone, locale)}</p>
      <p className="mt-4 text-muted-foreground">{t("intro", { name: reg.name })}</p>
      <FeedbackForm token={token} initialRating={initialRating} initialComment={existing?.comment ?? ""} isUpdate={Boolean(existing)} />
    </div>
  );
}
