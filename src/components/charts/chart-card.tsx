import type { ReactNode } from "react";

/** A titled chart panel with an optional caveat and a collapsible data table. */
export function ChartCard({ title, description, children, table, empty, emptyText }: {
  title: string;
  description?: string;
  children: ReactNode;
  table?: { caption: string; showLabel: string; head: string[]; rows: (string | number)[][] };
  empty?: boolean;
  emptyText?: string;
}) {
  return (
    <section className="rounded-xl border bg-card p-4 sm:p-5">
      <h2 className="font-semibold">{title}</h2>
      {description ? <p className="mt-0.5 text-sm text-muted-foreground">{description}</p> : null}
      <div className="mt-4">
        {empty ? <p className="flex h-32 items-center justify-center rounded-lg bg-muted/50 text-sm text-muted-foreground">{emptyText}</p> : children}
      </div>
      {table && !empty ? (
        <details className="mt-3 text-sm">
          <summary className="cursor-pointer text-muted-foreground hover:text-foreground">{table.showLabel}</summary>
          <div className="mt-2 max-h-72 overflow-auto rounded-lg border" tabIndex={0} role="region" aria-label={table.caption}>
            <table className="w-full text-left text-sm">
              <caption className="sr-only">{table.caption}</caption>
              <thead className="sticky top-0 bg-muted">
                <tr>{table.head.map((h, i) => <th key={h} scope="col" className={i ? "px-3 py-1.5 text-right font-medium" : "px-3 py-1.5 font-medium"}>{h}</th>)}</tr>
              </thead>
              <tbody>
                {table.rows.map((r, ri) => (
                  <tr key={ri} className="border-t">
                    {r.map((c, i) => <td key={i} className={i ? "px-3 py-1.5 text-right tabular-nums" : "px-3 py-1.5"}>{c}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      ) : null}
    </section>
  );
}

/** Headline number tile. */
export function StatTile({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-xl border bg-card p-4">
      <p className="text-sm text-muted-foreground">{label}</p>
      <p className="mt-1 text-2xl font-bold tracking-tight tabular-nums">{value}</p>
      {sub ? <p className="mt-0.5 text-xs text-muted-foreground">{sub}</p> : null}
    </div>
  );
}
