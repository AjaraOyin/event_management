import { Skeleton } from "@/components/ui/skeleton";

/**
 * Loading placeholders shaped like the real pages, so nothing jumps when the
 * content arrives. Each one is a polite live region that tells screen-reader
 * users the page is loading (the grey boxes themselves are hidden from them).
 */
function Status({ label, children, className }: { label: string; children: React.ReactNode; className?: string }) {
  return (
    <div role="status" aria-live="polite" className={className}>
      <span className="sr-only">{label}</span>
      <div aria-hidden="true">{children}</div>
    </div>
  );
}

function CardGrid({ count = 6 }: { count?: number }) {
  return (
    <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="overflow-hidden rounded-2xl border bg-card">
          <Skeleton className="aspect-[16/9] rounded-none" />
          <div className="space-y-2 p-4">
            <Skeleton className="h-4 w-24 rounded-full" />
            <Skeleton className="h-5 w-4/5" />
            <Skeleton className="h-4 w-3/5" />
          </div>
        </div>
      ))}
    </div>
  );
}

/** Generic dashboard page: title, actions, a row of stats and a list. */
export function DashboardPageSkeleton({ label }: { label: string }) {
  return (
    <Status label={label}>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-2">
          <Skeleton className="h-8 w-56" />
          <Skeleton className="h-4 w-72 max-w-full" />
        </div>
        <Skeleton className="h-9 w-32" />
      </div>
      <div className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-3">
        {[0, 1, 2].map((i) => <Skeleton key={i} className="h-28 rounded-2xl" />)}
      </div>
      <div className="mt-6 space-y-3 rounded-2xl border bg-card p-5">
        {[0, 1, 2, 3, 4].map((i) => (
          <div key={i} className="flex items-center gap-3">
            <Skeleton className="size-9 rounded-full" />
            <div className="flex-1 space-y-1.5">
              <Skeleton className="h-4 w-2/5" />
              <Skeleton className="h-3 w-1/4" />
            </div>
          </div>
        ))}
      </div>
    </Status>
  );
}

/** One event in the dashboard: header, action buttons, tabs, content. */
export function EventDashboardSkeleton({ label }: { label: string }) {
  return (
    <Status label={label}>
      <Skeleton className="h-4 w-40" />
      <Skeleton className="mt-2 h-8 w-80 max-w-full" />
      <Skeleton className="mt-2 h-4 w-64 max-w-full" />
      <div className="mt-4 flex flex-wrap gap-2">
        {[0, 1, 2].map((i) => <Skeleton key={i} className="h-8 w-24" />)}
      </div>
      <div className="mt-6 mb-6 flex gap-4 border-b pb-3">
        {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-5 w-20" />)}
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        {[0, 1, 2].map((i) => <Skeleton key={i} className="h-28 rounded-2xl" />)}
      </div>
      <Skeleton className="mt-6 h-64 rounded-2xl" />
    </Status>
  );
}

/** Public org landing: hero, filter bar, event cards. */
export function OrgPageSkeleton({ label }: { label: string }) {
  return (
    <Status label={label}>
      <div className="border-b bg-muted/40">
        <div className="mx-auto flex max-w-6xl items-center gap-6 px-4 py-10 sm:px-6 sm:py-14">
          <Skeleton className="size-16 rounded-2xl" />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-9 w-64 max-w-full" />
            <Skeleton className="h-4 w-80 max-w-full" />
          </div>
        </div>
      </div>
      <div className="mx-auto max-w-6xl px-4 pt-8 pb-20 sm:px-6">
        <Skeleton className="h-11 w-full rounded-xl" />
        <Skeleton className="mt-6 mb-4 h-6 w-40" />
        <CardGrid />
      </div>
    </Status>
  );
}

/** Public event page: cover, title, description and the registration box. */
export function EventPageSkeleton({ label }: { label: string }) {
  return (
    <Status label={label}>
      <Skeleton className="h-56 rounded-none sm:h-80" />
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <Skeleton className="-mt-16 h-7 w-40 rounded-full" />
        <Skeleton className="mt-4 h-10 w-3/4" />
        <div className="mt-8 grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1fr)_22rem]">
          <div className="space-y-3">
            {[0, 1, 2, 3, 4, 5].map((i) => <Skeleton key={i} className="h-4" style={{ width: `${95 - i * 7}%` }} />)}
          </div>
          <Skeleton className="h-72 rounded-2xl" />
        </div>
      </div>
    </Status>
  );
}

/** "My events" and similar card lists. */
export function ListPageSkeleton({ label }: { label: string }) {
  return (
    <Status label={label} className="mx-auto w-full max-w-6xl px-4 py-10 sm:px-6">
      <Skeleton className="h-9 w-48" />
      <Skeleton className="mt-2 mb-8 h-4 w-72 max-w-full" />
      <CardGrid count={3} />
    </Status>
  );
}
