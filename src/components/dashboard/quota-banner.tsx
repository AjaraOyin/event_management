import Link from "next/link";
import { MailWarning } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { emailQuota } from "@/lib/email";

/** Admins see this when today's email quota is nearly used up (emails then wait until tomorrow). */
export async function QuotaBanner() {
  const quota = await emailQuota();
  if (quota.remaining > quota.limit * 0.2) return null;
  const t = await getTranslations("dashboard.quotaBanner");
  return (
    <div role="status" className="flex items-center gap-2 border-b border-amber-300 bg-amber-50 px-4 py-2 text-sm text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
      <MailWarning className="size-4 shrink-0" />
      <span className="flex-1">{quota.remaining === 0 ? t("reached", { limit: quota.limit }) : t("low", { remaining: quota.remaining, limit: quota.limit })}</span>
      <Link href="/dashboard/settings" className="font-medium underline-offset-4 hover:underline">{t("details")}</Link>
    </div>
  );
}
