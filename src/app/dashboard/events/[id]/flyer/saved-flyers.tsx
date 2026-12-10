"use client";

/* eslint-disable @next/next/no-img-element -- Storage thumbnails, already sized */
import { useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useFormatter, useTranslations } from "next-intl";
import { Download, ImageOff, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { deleteFlyer } from "@/features/flyers/actions";
import { cn } from "@/lib/utils";

type Saved = { id: string; template: string; format: string; locale: string; headline: string; imageUrl: string | null; updatedAt: string };

export function SavedFlyers({ eventId, flyers, openId, now }: { eventId: string; flyers: Saved[]; openId: string | null; now: string }) {
  const t = useTranslations("flyer");
  const te = useTranslations("errors");
  const format = useFormatter();
  const router = useRouter();
  const [pending, start] = useTransition();

  const remove = (id: string) =>
    start(async () => {
      const res = await deleteFlyer(eventId, id);
      if (!res.ok) {
        toast.error(te(res.error));
        return;
      }
      toast.success(t("deleted"));
      router.replace(`/dashboard/events/${eventId}/flyer`, { scroll: false });
      router.refresh();
    });

  return (
    <section className="mt-10" aria-labelledby="saved-flyers">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 id="saved-flyers" className="text-lg font-semibold">{t("savedTitle")}</h2>
        {openId ? (
          <Button asChild variant="outline" size="sm"><Link href={`/dashboard/events/${eventId}/flyer`}><Plus className="size-4" /> {t("new")}</Link></Button>
        ) : null}
      </div>
      {flyers.length === 0 ? (
        <p className="rounded-2xl border border-dashed p-6 text-center text-sm text-muted-foreground">{t("savedEmpty")}</p>
      ) : (
        <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
          {flyers.map((f) => (
            <li key={f.id} className={cn("overflow-hidden rounded-xl border bg-card shadow-xs", openId === f.id && "ring-2 ring-primary")}>
              <div className="grid aspect-square place-items-center bg-muted">
                {f.imageUrl ? (
                  <img src={f.imageUrl} alt={f.headline} loading="lazy" className="h-full w-full object-contain" />
                ) : (
                  <ImageOff className="size-6 text-muted-foreground" aria-label={t("noImage")} />
                )}
              </div>
              <div className="space-y-2 p-3">
                <p className="truncate text-sm font-medium" title={f.headline}>{f.headline || "—"}</p>
                <p className="text-xs text-muted-foreground">
                  {t(`templates.${f.template}` as "templates.bold")} · {t(`formats.${f.format}` as "formats.square")} · {f.locale.toUpperCase()}
                  <br />
                  {format.relativeTime(new Date(f.updatedAt), new Date(now))}
                </p>
                <div className="flex gap-1">
                  <Button asChild size="sm" variant="secondary" className="flex-1">
                    <Link href={`/dashboard/events/${eventId}/flyer?flyer=${f.id}`} scroll={false}><Pencil className="size-3.5" /> {t("edit")}</Link>
                  </Button>
                  {f.imageUrl ? (
                    <Button asChild size="icon-sm" variant="outline">
                      <a href={`${f.imageUrl}&download=${encodeURIComponent(`flyer-${f.format}.png`)}`} aria-label={t("downloadPng")}><Download className="size-3.5" /></a>
                    </Button>
                  ) : null}
                  <AlertDialog>
                    <AlertDialogTrigger asChild>
                      <Button size="icon-sm" variant="outline" aria-label={t("delete")} disabled={pending}><Trash2 className="size-3.5" /></Button>
                    </AlertDialogTrigger>
                    <AlertDialogContent>
                      <AlertDialogHeader>
                        <AlertDialogTitle>{t("deleteTitle")}</AlertDialogTitle>
                        <AlertDialogDescription>{t("deleteBody")}</AlertDialogDescription>
                      </AlertDialogHeader>
                      <AlertDialogFooter>
                        <AlertDialogCancel>{t("cancel")}</AlertDialogCancel>
                        <AlertDialogAction onClick={() => remove(f.id)}>{t("delete")}</AlertDialogAction>
                      </AlertDialogFooter>
                    </AlertDialogContent>
                  </AlertDialog>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
