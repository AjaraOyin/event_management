import { getTranslations } from "next-intl/server";
import { ListPageSkeleton } from "@/components/skeletons";

export default async function Loading() {
  const t = await getTranslations("common");
  return <ListPageSkeleton label={t("loading")} />;
}
