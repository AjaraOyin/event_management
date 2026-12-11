import { getTranslations } from "next-intl/server";
import { EventDashboardSkeleton } from "@/components/skeletons";

export default async function Loading() {
  const t = await getTranslations("common");
  return <EventDashboardSkeleton label={t("loading")} />;
}
