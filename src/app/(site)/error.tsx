"use client";

import { ErrorState } from "@/components/error-state";

export default function SiteError({ error, retry }: { error: unknown; retry: () => void }) {
  return <ErrorState error={error} retry={retry} homeHref="/" homeLabel="home" />;
}
