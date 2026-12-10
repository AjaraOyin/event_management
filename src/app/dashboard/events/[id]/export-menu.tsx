"use client";

import { useTranslations } from "next-intl";
import { Download, FileSpreadsheet, FileText } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

/** Plain links: the browser downloads the file the server generates. */
export function ExportMenu({ eventId, type }: { eventId: string; type: "registrations" | "attendance" }) {
  const t = useTranslations("tables");
  const href = (format: "xlsx" | "csv") => `/dashboard/events/${eventId}/export?type=${type}&format=${format}`;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button><Download className="size-4" /> {t("download")}</Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem asChild><a href={href("xlsx")} download><FileSpreadsheet className="size-4" /> {t("excel")}</a></DropdownMenuItem>
        <DropdownMenuItem asChild><a href={href("csv")} download><FileText className="size-4" /> {t("csv")}</a></DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
