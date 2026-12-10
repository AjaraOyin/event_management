"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Download, FileSpreadsheet } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";

/** Admins: every event in a date range, as one workbook. */
export function OrgExportDialog({ defaultFrom, defaultTo }: { defaultFrom: string; defaultTo: string }) {
  const t = useTranslations("orgExport");
  const [from, setFrom] = useState(defaultFrom);
  const [to, setTo] = useState(defaultTo);
  const [mode, setMode] = useState<"sheets" | "combined">("sheets");
  const [format, setFormat] = useState<"xlsx" | "csv">("xlsx");
  const valid = from && to && from <= to;
  const href = `/dashboard/export?from=${from}&to=${to}&mode=${mode}&format=${format}`;

  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="outline"><FileSpreadsheet className="size-4" /> {t("button")}</Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t("title")}</DialogTitle>
          <DialogDescription>{t("description")}</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5"><Label htmlFor="ox-from">{t("from")}</Label><Input id="ox-from" type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></div>
            <div className="space-y-1.5"><Label htmlFor="ox-to">{t("to")}</Label><Input id="ox-to" type="date" value={to} onChange={(e) => setTo(e.target.value)} /></div>
          </div>
          <fieldset className="space-y-2">
            <legend className="text-sm font-medium">{t("format")}</legend>
            <RadioGroup value={format} onValueChange={(v) => setFormat(v as "xlsx" | "csv")} className="grid grid-cols-2 gap-2">
              {(["xlsx", "csv"] as const).map((f) => (
                <Label key={f} htmlFor={`ox-f-${f}`} className="flex cursor-pointer items-center gap-2 rounded-lg border p-3 font-normal has-[[data-state=checked]]:border-primary">
                  <RadioGroupItem id={`ox-f-${f}`} value={f} /> {t(`formats.${f}`)}
                </Label>
              ))}
            </RadioGroup>
          </fieldset>
          {format === "xlsx" ? (
            <fieldset className="space-y-2">
              <legend className="text-sm font-medium">{t("layout")}</legend>
              <RadioGroup value={mode} onValueChange={(v) => setMode(v as "sheets" | "combined")} className="gap-2">
                {(["sheets", "combined"] as const).map((m) => (
                  <Label key={m} htmlFor={`ox-m-${m}`} className="flex cursor-pointer items-start gap-2.5 rounded-lg border p-3 font-normal has-[[data-state=checked]]:border-primary">
                    <RadioGroupItem id={`ox-m-${m}`} value={m} className="mt-0.5" />
                    <span><span className="block font-medium">{t(`modes.${m}.title`)}</span><span className="block text-xs text-muted-foreground">{t(`modes.${m}.body`)}</span></span>
                  </Label>
                ))}
              </RadioGroup>
            </fieldset>
          ) : (
            <p className="text-xs text-muted-foreground">{t("csvNote")}</p>
          )}
        </div>
        <DialogFooter>
          <Button asChild disabled={!valid}>
            <a href={valid ? href : undefined} download aria-disabled={!valid}><Download className="size-4" /> {t("download")}</a>
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
