import { getTranslations } from "next-intl/server";
import { EventPageSkeleton } from "@/components/skeletons";

export default async function Loading() {
  const t = await getTranslations("common");
  return <EventPageSkeleton label={t("loading")} />;
}
