import { getTranslations } from "next-intl/server";
import { DashboardPageSkeleton } from "@/components/skeletons";

export default async function Loading() {
  const t = await getTranslations("common");
  return <DashboardPageSkeleton label={t("loading")} />;
}
