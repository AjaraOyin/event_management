import { cn } from "@/lib/utils";

/** Gather wordmark: a little "gathering" of dots around a center. */
export function Logo({ className }: { className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-2 font-heading text-lg font-semibold tracking-tight", className)}>
      <svg viewBox="0 0 32 32" aria-hidden="true" className="size-7 shrink-0">
        <rect width="32" height="32" rx="9" className="fill-primary" />
        <circle cx="16" cy="16" r="4" className="fill-primary-foreground" />
        <circle cx="16" cy="7.5" r="2.2" className="fill-primary-foreground/80" />
        <circle cx="24.5" cy="16" r="2.2" className="fill-primary-foreground/80" />
        <circle cx="16" cy="24.5" r="2.2" className="fill-primary-foreground/80" />
        <circle cx="7.5" cy="16" r="2.2" className="fill-primary-foreground/80" />
      </svg>
      <span>Gather</span>
    </span>
  );
}
