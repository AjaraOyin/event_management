import { getTranslations } from "next-intl/server";
import { OrgPageSkeleton } from "@/components/skeletons";

export default async function Loading() {
  const t = await getTranslations("common");
  return <OrgPageSkeleton label={t("loading")} />;
}
