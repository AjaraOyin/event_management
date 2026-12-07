import { useTranslations } from "next-intl";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

type Status = "draft" | "pending_approval" | "published" | "completed" | "cancelled";

const styles: Record<Status, string> = {
  draft: "border-dashed bg-transparent text-muted-foreground",
  pending_approval: "bg-amber-100 text-amber-900 dark:bg-amber-500/15 dark:text-amber-300",
  published: "bg-emerald-100 text-emerald-900 dark:bg-emerald-500/15 dark:text-emerald-300",
  completed: "bg-secondary text-secondary-foreground",
  cancelled: "bg-red-100 text-red-900 dark:bg-red-500/15 dark:text-red-300",
};

export function StatusBadge({ status, className }: { status: Status; className?: string }) {
  const t = useTranslations("eventStatus");
  return <Badge variant="outline" className={cn("border-transparent", styles[status], className)}>{t(status)}</Badge>;
}
