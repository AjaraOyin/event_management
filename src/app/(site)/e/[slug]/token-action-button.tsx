"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { CheckCircle2, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { cancelByLink, confirmByLink } from "@/features/registration/actions";

/** Explicit confirmation for signed links (email scanners pre-open links, so GET must do nothing). */
export function TokenActionButton({ kind, token, label, destructive }: { kind: "confirm" | "cancel"; token: string; label: string; destructive?: boolean }) {
  const t = useTranslations("cancelRegistration");
  const te = useTranslations("errors");
  const [pending, startTransition] = useTransition();
  const [done, setDone] = useState(false);

  if (done) {
    return (
      <p className="inline-flex items-center gap-2 font-medium text-emerald-700 dark:text-emerald-400">
        <CheckCircle2 className="size-5" /> {t("done")}
      </p>
    );
  }

  return (
    <Button
      size="lg"
      variant={destructive ? "destructive" : "default"}
      className="w-full"
      disabled={pending}
      onClick={() =>
        startTransition(async () => {
          if (kind === "confirm") {
            const res = await confirmByLink(token); // redirects to the ticket on success
            if (res && !res.ok) toast.error(te("generic"));
          } else {
            const res = await cancelByLink(token);
            if (res.ok) setDone(true);
            else toast.error(te(res.error === "rateLimited" ? "rateLimited" : "generic"));
          }
        })
      }
    >
      {pending ? <Loader2 className="size-4 animate-spin" /> : null} {label}
    </Button>
  );
}
