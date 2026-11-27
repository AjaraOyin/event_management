import type { Metadata } from "next";
import { Ticket } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { EmptyState } from "@/components/empty-state";
import { requireUser } from "@/lib/auth/session";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("me");
  return { title: t("title") };
}

// Phase 5 fills this with tickets, past events and certificates.
export default async function MyEventsPage() {
  await requireUser("/me");
  const t = await getTranslations("me");

  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6">
      <h1 className="mb-8 text-2xl font-bold tracking-tight sm:text-3xl">{t("title")}</h1>
      <EmptyState icon={Ticket} title={t("emptyTitle")} body={t("emptyBody")} />
    </div>
  );
}
