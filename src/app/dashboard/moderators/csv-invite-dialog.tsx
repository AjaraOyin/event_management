"use client";

import { useMemo, useRef, useState, useTransition } from "react";
import { useLocale, useTranslations } from "next-intl";
import { AlertTriangle, CheckCircle2, Download, FileUp, Loader2, Upload } from "lucide-react";
import { toast } from "sonner";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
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
import { bulkInvite } from "@/features/team/actions";
import { MAX_BULK_INVITES, parseInviteCsv, type CsvParseResult } from "@/features/team/csv";
import type { BulkInviteRowResult } from "@/features/team/schema";

type Group = { id: string; name: string; slug: string };

export function CsvInviteDialog({ groups }: { groups: Group[] }) {
  const t = useTranslations("team.csv");
  const te = useTranslations("errors");
  const locale = useLocale() as "en" | "fr";
  const [open, setOpen] = useState(false);
  const [fileName, setFileName] = useState<string | null>(null);
  const [parsed, setParsed] = useState<CsvParseResult | null>(null);
  const [results, setResults] = useState<BulkInviteRowResult[] | null>(null);
  const [pending, startTransition] = useTransition();
  const inputRef = useRef<HTMLInputElement>(null);
  const groupName = useMemo(() => new Map(groups.map((g) => [g.id, g.name])), [groups]);

  const reset = () => {
    setFileName(null);
    setParsed(null);
    setResults(null);
    if (inputRef.current) inputRef.current.value = "";
  };

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    if (file.size > 1_000_000) {
      toast.error(t("tooBig"));
      return;
    }
    setFileName(file.name);
    setResults(null);
    setParsed(parseInviteCsv(await file.text(), groups));
  };

  const downloadTemplate = () => {
    const sample = `email,name,group\njane@example.com,Jane Doe,${groups[0]?.name ?? "Robotics Club"}\njane@example.com,,${groups[1]?.name ?? "Music Club"}\n`;
    const url = URL.createObjectURL(new Blob([sample], { type: "text/csv" }));
    const a = Object.assign(document.createElement("a"), { href: url, download: "moderator-invites.csv" });
    a.click();
    URL.revokeObjectURL(url);
  };

  const submit = () => {
    if (!parsed) return;
    startTransition(async () => {
      const res = await bulkInvite({
        locale,
        invites: parsed.invites.map((i) => ({ email: i.email, name: i.name, groupIds: i.groupIds })),
      });
      if (!res.ok) {
        toast.error(
          res.error === "quota"
            ? t("quota", { needed: Number(res.detail?.needed ?? 0), remaining: Number(res.detail?.remaining ?? 0) })
            : te(res.error),
        );
        return;
      }
      setResults(res.data.results);
      const invited = res.data.results.filter((r) => r.status === "invited" || r.status === "emailQueued").length;
      toast.success(t("done", { count: invited }));
    });
  };

  const sendable = parsed ? parsed.invites.length > 0 && !parsed.tooMany : false;
  const resultByEmail = new Map(results?.map((r) => [r.email, r.status]));

  return (
    <Dialog open={open} onOpenChange={(o) => { setOpen(o); if (!o) reset(); }}>
      <DialogTrigger asChild>
        <Button variant="outline"><FileUp className="size-4" /> {t("button")}</Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{t("title")}</DialogTitle>
          <DialogDescription>{t("description", { max: MAX_BULK_INVITES })}</DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" onClick={() => inputRef.current?.click()} variant="secondary">
              <Upload className="size-4" /> {fileName ?? t("choose")}
            </Button>
            <input
              ref={inputRef}
              type="file"
              accept=".csv,text/csv"
              className="sr-only"
              aria-label={t("choose")}
              onChange={(e) => onFile(e.target.files?.[0])}
            />
            <Button type="button" variant="link" size="sm" onClick={downloadTemplate}>
              <Download className="size-4" /> {t("template")}
            </Button>
          </div>

          {parsed ? (
            <>
              {parsed.tooMany ? (
                <Alert variant="destructive"><AlertDescription>{t("tooMany", { max: MAX_BULK_INVITES })}</AlertDescription></Alert>
              ) : null}
              {parsed.invalidLines.length ? (
                <Alert>
                  <AlertTriangle className="size-4" />
                  <AlertDescription>
                    {t("invalidLines", { lines: parsed.invalidLines.map((l) => l.line).join(", ") })}
                  </AlertDescription>
                </Alert>
              ) : null}

              <p className="text-sm text-muted-foreground">{t("summary", { count: parsed.invites.length })}</p>
              <div className="max-h-72 overflow-y-auto rounded-lg border">
                <table className="w-full text-sm">
                  <thead className="sticky top-0 bg-muted/80 text-left backdrop-blur">
                    <tr>
                      <th className="px-3 py-2 font-medium">{t("colEmail")}</th>
                      <th className="px-3 py-2 font-medium">{t("colName")}</th>
                      <th className="px-3 py-2 font-medium">{t("colGroups")}</th>
                      {results ? <th className="px-3 py-2 font-medium">{t("colResult")}</th> : null}
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {parsed.invites.map((inv) => {
                      const status = resultByEmail.get(inv.email);
                      return (
                        <tr key={inv.email}>
                          <td className="max-w-48 truncate px-3 py-2">{inv.email}</td>
                          <td className="max-w-32 truncate px-3 py-2 text-muted-foreground">{inv.name ?? "—"}</td>
                          <td className="px-3 py-2">
                            <div className="flex flex-wrap gap-1">
                              {inv.groupIds.map((id) => <Badge key={id} variant="outline">{groupName.get(id)}</Badge>)}
                              {inv.unknownGroups.map((g) => (
                                <Badge key={g} variant="destructive" title={t("unknownGroup")}>{g}?</Badge>
                              ))}
                            </div>
                          </td>
                          {results ? (
                            <td className="px-3 py-2 whitespace-nowrap">
                              {status === "invited" || status === "emailQueued" ? (
                                <span className="inline-flex items-center gap-1 text-green-600 dark:text-green-400">
                                  <CheckCircle2 className="size-4" /> {t(`status.${status}`)}
                                </span>
                              ) : (
                                <span className="text-muted-foreground">{status ? t(`status.${status}`) : ""}</span>
                              )}
                            </td>
                          ) : null}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              {parsed.invites.some((i) => i.unknownGroups.length) ? (
                <p className="text-xs text-muted-foreground">{t("unknownGroupsNote")}</p>
              ) : null}
            </>
          ) : (
            <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">{t("format")}</p>
          )}
        </div>

        <DialogFooter>
          <Button type="button" variant="ghost" onClick={() => setOpen(false)}>{results ? t("close") : t("cancel")}</Button>
          {!results ? (
            <Button type="button" onClick={submit} disabled={!sendable || pending}>
              {pending ? <Loader2 className="size-4 animate-spin" /> : null}
              {t("send", { count: parsed?.invites.length ?? 0 })}
            </Button>
          ) : null}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
