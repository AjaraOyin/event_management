"use client";

import { Area, AreaChart, Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

/**
 * Single-series charts in the org's brand colour (--primary). One series
 * means no legend; values and labels use text colours, and each chart has a
 * "show data" table next to it (see ChartData), so nothing relies on colour.
 */

export type Point = { label: string; value: number; hint?: string };

const tick = { fill: "var(--muted-foreground)", fontSize: 12 };
const fmt = (n: number, locale: string) => new Intl.NumberFormat(locale).format(n);

function TooltipBox({ active, payload, valueName, locale }: { active?: boolean; payload?: readonly { payload?: Point }[]; valueName: string; locale: string }) {
  const p = active ? payload?.[0]?.payload : undefined;
  if (!p) return null;
  return (
    <div className="rounded-lg border bg-popover px-3 py-2 text-xs text-popover-foreground shadow-md">
      <p className="font-medium">{p.hint ?? p.label}</p>
      <p className="mt-0.5 text-muted-foreground"><span className="font-semibold text-foreground tabular-nums">{fmt(p.value, locale)}</span> {valueName}</p>
    </div>
  );
}

type ChartProps = { data: Point[]; valueName: string; locale: string; height?: number; ariaLabel: string };

/** Vertical bars (counts per bucket: day, 15 min, month). */
export function ColumnChart({ data, valueName, locale, height = 220, ariaLabel }: ChartProps) {
  return (
    <div role="img" aria-label={ariaLabel} style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 4, left: -16, bottom: 0 }}>
          <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="3 3" />
          <XAxis dataKey="label" tick={tick} tickLine={false} axisLine={false} interval="preserveStartEnd" minTickGap={16} />
          <YAxis allowDecimals={false} tick={tick} tickLine={false} axisLine={false} width={44} />
          <Tooltip cursor={{ fill: "var(--muted)", opacity: 0.6 }} content={(p) => <TooltipBox {...p} valueName={valueName} locale={locale} />} />
          <Bar dataKey="value" fill="var(--primary)" radius={[4, 4, 0, 0]} maxBarSize={28} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Horizontal bars for named categories (groups), sorted by the caller. */
export function RowChart({ data, valueName, locale, ariaLabel }: Omit<ChartProps, "height">) {
  const height = Math.max(data.length * 34 + 24, 80);
  return (
    <div role="img" aria-label={ariaLabel} style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} layout="vertical" margin={{ top: 0, right: 12, left: 0, bottom: 0 }}>
          <CartesianGrid horizontal={false} stroke="var(--border)" strokeDasharray="3 3" />
          <XAxis type="number" allowDecimals={false} tick={tick} tickLine={false} axisLine={false} />
          <YAxis type="category" dataKey="label" tick={tick} tickLine={false} axisLine={false} width={120} />
          <Tooltip cursor={{ fill: "var(--muted)", opacity: 0.6 }} content={(p) => <TooltipBox {...p} valueName={valueName} locale={locale} />} />
          <Bar dataKey="value" fill="var(--primary)" radius={[0, 4, 4, 0]} maxBarSize={20} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Running total over time. */
export function TrendChart({ data, valueName, locale, height = 220, ariaLabel }: ChartProps) {
  return (
    <div role="img" aria-label={ariaLabel} style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 8, right: 4, left: -16, bottom: 0 }}>
          <defs>
            <linearGradient id="trendFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--primary)" stopOpacity={0.25} />
              <stop offset="100%" stopColor="var(--primary)" stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="3 3" />
          <XAxis dataKey="label" tick={tick} tickLine={false} axisLine={false} interval="preserveStartEnd" minTickGap={24} />
          <YAxis allowDecimals={false} tick={tick} tickLine={false} axisLine={false} width={44} />
          <Tooltip cursor={{ stroke: "var(--muted-foreground)", strokeDasharray: "3 3" }} content={(p) => <TooltipBox {...p} valueName={valueName} locale={locale} />} />
          <Area type="monotone" dataKey="value" stroke="var(--primary)" strokeWidth={2} fill="url(#trendFill)" activeDot={{ r: 4, stroke: "var(--background)", strokeWidth: 2 }} dot={false} isAnimationActive={false} />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
