"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { UserPlus, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { addComoderator, removeComoderator } from "@/features/events/actions";

type Person = { id: string; name: string };

/** Admin only: lets a club's VP help with check-in without making them a moderator of everything. */
export function Comoderators({ eventId, ownerId, current, candidates }: { eventId: string; ownerId: string | null; current: Person[]; candidates: Person[] }) {
  const t = useTranslations("eventPage.comods");
  const te = useTranslations("errors");
  const [pick, setPick] = useState("");
  const [pending, startTransition] = useTransition();
  const available = candidates.filter((c) => c.id !== ownerId && !current.some((x) => x.id === c.id));

  const run = (fn: () => Promise<{ ok: boolean; error?: string }>, msg: string) =>
    startTransition(async () => {
      const res = await fn();
      if (res.ok) { toast.success(msg); setPick(""); }
      else toast.error(te((res.error ?? "generic") as "generic"));
    });

  return (
    <section className="rounded-2xl border bg-card p-5 shadow-xs" aria-labelledby="comods-heading">
      <h2 id="comods-heading" className="font-semibold">{t("title")}</h2>
      <p className="mt-1 text-sm text-muted-foreground">{t("description")}</p>
      {current.length ? (
        <ul className="mt-4 space-y-1.5">
          {current.map((p) => (
            <li key={p.id} className="flex items-center justify-between rounded-lg bg-muted/60 px-3 py-1.5 text-sm">
              {p.name}
              <Button variant="ghost" size="icon" aria-label={t("remove", { name: p.name })} disabled={pending} onClick={() => run(() => removeComoderator(eventId, p.id), t("removed"))}>
                <X className="size-4" />
              </Button>
            </li>
          ))}
        </ul>
      ) : null}
      {available.length ? (
        <div className="mt-4 flex gap-2">
          <Select value={pick} onValueChange={setPick}>
            <SelectTrigger className="w-full min-w-0 flex-1" aria-label={t("choose")}><SelectValue placeholder={t("choose")} /></SelectTrigger>
            <SelectContent>{available.map((p) => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}</SelectContent>
          </Select>
          <Button className="shrink-0" disabled={!pick || pending} onClick={() => run(() => addComoderator(eventId, pick), t("added"))}>
            <UserPlus className="size-4" /> {t("add")}
          </Button>
        </div>
      ) : null}
    </section>
  );
}
