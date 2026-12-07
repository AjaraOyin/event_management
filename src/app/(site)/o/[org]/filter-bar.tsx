"use client";

import { useEffect, useState, useTransition } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Loader2, Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { filtersToQuery, hasActiveFilters, type Filters } from "@/features/public/filters";

const ALL = "__all";

/** Filters are kept in the URL so filtered views can be shared and bookmarked. */
export function FilterBar({
  filters,
  groups,
  categories,
  groupsLabel,
}: {
  filters: Filters;
  groups: { name: string; slug: string }[];
  categories: string[];
  groupsLabel: string;
}) {
  const t = useTranslations("public.filters");
  const router = useRouter();
  const pathname = usePathname();
  const [pending, startTransition] = useTransition();
  const [q, setQ] = useState(filters.q);

  const apply = (patch: Partial<Filters>) =>
    startTransition(() => router.replace(`${pathname}${filtersToQuery({ ...filters, ...patch, page: 1 })}`, { scroll: false }));

  // debounce typing in the search box
  useEffect(() => {
    if (q === filters.q) return;
    const id = setTimeout(() => apply({ q: q.trim() }), 350);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);

  return (
    <div className="space-y-3" role="search" aria-label={t("label")}>
      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
        <Input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={t("search")}
          aria-label={t("search")}
          className="h-11 rounded-xl pl-9 text-base sm:text-sm"
        />
        {pending ? <Loader2 className="absolute top-1/2 right-3 size-4 -translate-y-1/2 animate-spin text-muted-foreground" /> : null}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {groups.length ? (
          <Select value={filters.group ?? ALL} onValueChange={(v) => apply({ group: v === ALL ? null : v })}>
            <SelectTrigger className="h-9 w-auto min-w-36 rounded-full" aria-label={groupsLabel}><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>{t("allGroups", { label: groupsLabel.toLowerCase() })}</SelectItem>
              {groups.map((g) => <SelectItem key={g.slug} value={g.slug}>{g.name}</SelectItem>)}
            </SelectContent>
          </Select>
        ) : null}

        <Select value={filters.when ?? ALL} onValueChange={(v) => apply({ when: v === ALL ? null : (v as Filters["when"]) })}>
          <SelectTrigger className="h-9 w-auto min-w-32 rounded-full" aria-label={t("when")}><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>{t("anyTime")}</SelectItem>
            <SelectItem value="today">{t("today")}</SelectItem>
            <SelectItem value="week">{t("week")}</SelectItem>
            <SelectItem value="month">{t("month")}</SelectItem>
            <SelectItem value="custom">{t("custom")}</SelectItem>
          </SelectContent>
        </Select>

        {filters.when === "custom" ? (
          <div className="flex items-center gap-1.5">
            <Input type="date" aria-label={t("from")} className="h-9 w-auto rounded-full" value={filters.from ?? ""} onChange={(e) => apply({ from: e.target.value || null })} />
            <span className="text-muted-foreground">–</span>
            <Input type="date" aria-label={t("to")} className="h-9 w-auto rounded-full" value={filters.to ?? ""} onChange={(e) => apply({ to: e.target.value || null })} />
          </div>
        ) : null}

        <Select value={filters.format ?? ALL} onValueChange={(v) => apply({ format: v === ALL ? null : (v as Filters["format"]) })}>
          <SelectTrigger className="h-9 w-auto min-w-32 rounded-full" aria-label={t("format")}><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>{t("anyFormat")}</SelectItem>
            <SelectItem value="in_person">{t("inPerson")}</SelectItem>
            <SelectItem value="online">{t("online")}</SelectItem>
          </SelectContent>
        </Select>

        {categories.length ? (
          <Select value={filters.category ?? ALL} onValueChange={(v) => apply({ category: v === ALL ? null : v })}>
            <SelectTrigger className="h-9 w-auto min-w-32 rounded-full" aria-label={t("category")}><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>{t("allCategories")}</SelectItem>
              {categories.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}
            </SelectContent>
          </Select>
        ) : null}

        <label className="flex h-9 cursor-pointer items-center gap-2 rounded-full border px-3 text-sm">
          <Switch checked={filters.available} onCheckedChange={(v) => apply({ available: v })} aria-label={t("available")} />
          {t("available")}
        </label>

        {filters.tag ? (
          <Button variant="secondary" size="sm" className="h-9 rounded-full" onClick={() => apply({ tag: null })}>
            #{filters.tag} <X className="size-3.5" aria-label={t("removeTag")} />
          </Button>
        ) : null}

        {hasActiveFilters(filters) ? (
          <Button variant="ghost" size="sm" className="h-9 rounded-full" onClick={() => { setQ(""); startTransition(() => router.replace(pathname, { scroll: false })); }}>
            {t("clear")}
          </Button>
        ) : null}
      </div>
    </div>
  );
}
