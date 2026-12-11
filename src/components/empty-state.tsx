import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

/** Friendly empty state: icon in a soft halo, title, body and an optional action. */
export function EmptyState({
  icon: Icon,
  title,
  body,
  action,
  className,
  heading: Heading = "h2",
}: {
  icon: LucideIcon;
  title: string;
  body: string;
  action?: React.ReactNode;
  className?: string;
  /** "h1" when the empty state is the whole page (error pages, access denied). */
  heading?: "h1" | "h2";
}) {
  return (
    <div className={cn("flex flex-col items-center rounded-2xl border border-dashed px-6 py-14 text-center", className)}>
      <div className="relative mb-5">
        <div className="absolute inset-0 -m-3 rounded-full bg-primary/10 blur-md" aria-hidden="true" />
        <div className="relative flex size-14 items-center justify-center rounded-2xl bg-primary/10 text-primary">
          <Icon className="size-7" aria-hidden="true" />
        </div>
      </div>
      <Heading className="text-lg font-semibold">{title}</Heading>
      <p className="mt-1.5 max-w-sm text-sm text-muted-foreground">{body}</p>
      {action ? <div className="mt-6">{action}</div> : null}
    </div>
  );
}
