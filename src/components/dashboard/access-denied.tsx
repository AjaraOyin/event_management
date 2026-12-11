import Link from "next/link";
import { ShieldAlert } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { EmptyState } from "@/components/empty-state";
import { Button } from "@/components/ui/button";

/** Shown on admin-only pages to moderators. The database enforces the same rule. */
export async function AccessDenied() {
  const t = await getTranslations("dashboard.accessDenied");
  return (
    <EmptyState
 heading="h1"
      icon={ShieldAlert}
      title={t("title")}
      body={t("body")}
      action={<Button asChild variant="outline"><Link href="/dashboard">{t("back")}</Link></Button>}
    />
  );
}
