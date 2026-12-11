"use client";

import { useEffect } from "react";
import Link from "next/link";
import { TriangleAlert } from "lucide-react";
import { useTranslations } from "next-intl";
import { EmptyState } from "@/components/empty-state";
import { Button } from "@/components/ui/button";

/**
 * Friendly fallback for error.tsx boundaries. Server errors reach the browser
 * without their message (Next hides it); the digest lets us match the
 * server log when someone reports the problem.
 */
export function ErrorState({ error, retry, homeHref, homeLabel }: {
  error: unknown;
  retry: () => void;
  homeHref: string;
  homeLabel: "home" | "dashboard";
}) {
  const t = useTranslations("errorPage");
  const digest = error instanceof Error && "digest" in error ? String((error as Error & { digest?: string }).digest ?? "") : "";

  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-16 sm:px-6" role="alert">
      <EmptyState
        heading="h1"
        icon={TriangleAlert}
        title={t("title")}
        body={t("body")}
        action={
          <div className="flex flex-col items-center gap-3">
            <div className="flex flex-wrap justify-center gap-2">
              <Button onClick={() => retry()}>{t("retry")}</Button>
              <Button asChild variant="outline"><Link href={homeHref}>{t(homeLabel)}</Link></Button>
            </div>
            {digest ? <p className="text-xs text-muted-foreground">{t("reference", { code: digest })}</p> : null}
          </div>
        }
      />
    </div>
  );
}
