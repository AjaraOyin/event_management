"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { CheckCircle2, Loader2, Star } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { submitFeedback } from "@/features/feedback/actions";
import { cn } from "@/lib/utils";

export function FeedbackForm({ token, initialRating, initialComment, isUpdate }: { token: string; initialRating: number; initialComment: string; isUpdate: boolean }) {
  const t = useTranslations("feedback");
  const te = useTranslations("errors");
  const [rating, setRating] = useState(initialRating);
  const [hover, setHover] = useState(0);
  const [comment, setComment] = useState(initialComment);
  const [done, setDone] = useState(false);
  const [pending, startTransition] = useTransition();

  if (done) {
    return (
      <div className="mt-8 rounded-2xl border bg-card p-6 text-center">
        <CheckCircle2 className="mx-auto size-10 text-emerald-600 dark:text-emerald-400" />
        <p className="mt-3 text-lg font-semibold">{t("thanksTitle")}</p>
        <p className="mt-1 text-sm text-muted-foreground">{t("thanksBody")}</p>
        <Button variant="link" className="mt-2" onClick={() => setDone(false)}>{t("edit")}</Button>
      </div>
    );
  }

  const shown = hover || rating;
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!rating) return toast.error(t("pickRating"));
    startTransition(async () => {
      const res = await submitFeedback(token, { rating, comment });
      if (res.ok) setDone(true);
      else toast.error(res.error === "closed" ? t("closedTitle") : te(res.error === "rateLimited" ? "rateLimited" : res.error === "invalid" ? "invalid" : "generic"));
    });
  };

  return (
    <form onSubmit={submit} className="mt-8 space-y-6 rounded-2xl border bg-card p-6">
      <fieldset>
        <legend className="text-sm font-medium">{t("ratingLabel")}</legend>
        <div role="radiogroup" aria-label={t("ratingLabel")} className="mt-3 flex gap-1" onMouseLeave={() => setHover(0)}>
          {[1, 2, 3, 4, 5].map((n) => (
            <button
              key={n}
              type="button"
              role="radio"
              aria-checked={rating === n}
              aria-label={t("star", { n })}
              onClick={() => setRating(n)}
              onMouseEnter={() => setHover(n)}
              onKeyDown={(e) => {
                const step = e.key === "ArrowRight" || e.key === "ArrowUp" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowDown" ? -1 : 0;
                if (!step) return;
                e.preventDefault();
                const next = Math.min(5, Math.max(1, (rating || (step > 0 ? 0 : 2)) + step));
                setRating(next);
                (e.currentTarget.parentElement?.children[next - 1] as HTMLElement | undefined)?.focus();
              }}
              tabIndex={rating === n || (!rating && n === 1) ? 0 : -1}
              className="rounded-lg p-1.5 outline-none transition hover:scale-110 focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Star className={cn("size-9 transition-colors", n <= shown ? "fill-amber-400 text-amber-400" : "text-muted-foreground/40")} />
            </button>
          ))}
        </div>
        <p className="mt-2 h-5 text-sm text-muted-foreground" aria-live="polite">{shown ? t(`scale.${shown as 1 | 2 | 3 | 4 | 5}`) : ""}</p>
      </fieldset>

      <div className="space-y-2">
        <Label htmlFor="comment">{t("commentLabel")}</Label>
        <Textarea id="comment" value={comment} onChange={(e) => setComment(e.target.value)} maxLength={2000} rows={5} placeholder={t("commentPlaceholder")} />
        <p className="text-xs text-muted-foreground">{t("privacy")}</p>
      </div>

      <Button type="submit" size="lg" className="w-full" disabled={pending}>
        {pending ? <Loader2 className="size-4 animate-spin" /> : null} {isUpdate ? t("update") : t("submit")}
      </Button>
    </form>
  );
}
