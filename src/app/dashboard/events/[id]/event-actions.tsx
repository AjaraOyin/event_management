"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Ban, CheckCircle2, Copy, EyeOff, Loader2, MoreHorizontal, Send, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { cancelEvent, deleteEvent, duplicateEvent, publishEvent, unpublishEvent } from "@/features/events/actions";

type Props = {
  eventId: string;
  status: "draft" | "pending_approval" | "published" | "completed" | "cancelled";
  isPast: boolean;
  isAdmin: boolean;
  canDelete: boolean;
  requiresApproval: boolean;
  hasRegistrations: boolean;
};

export function EventActions({ eventId, status, isPast, isAdmin, canDelete, requiresApproval, hasRegistrations }: Props) {
  const t = useTranslations("eventPage");
  const te = useTranslations("errors");
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [dialog, setDialog] = useState<"cancel" | "delete" | null>(null);
  const [reason, setReason] = useState("");

  const run = (fn: () => Promise<{ ok: boolean; error?: string; data?: unknown }>, success: string, after?: (data: unknown) => void) =>
    startTransition(async () => {
      const res = await fn();
      if (!res.ok) return void toast.error(te((res.error ?? "generic") as "generic"));
      toast.success(success);
      setDialog(null);
      if (after) after(res.data);
      else router.refresh();
    });

  const canPublish = (status === "draft" || (status === "pending_approval" && isAdmin)) && !isPast;
  const publishLabel = status === "pending_approval" ? t("approve") : requiresApproval ? t("submitForApproval") : t("publish");

  return (
    <>
      {canPublish ? (
        <Button
          disabled={pending}
          onClick={() =>
            run(() => publishEvent(eventId), status === "pending_approval" ? t("approved") : requiresApproval ? t("submitted") : t("publishedToast"))
          }
        >
          {pending ? <Loader2 className="size-4 animate-spin" /> : status === "pending_approval" ? <CheckCircle2 className="size-4" /> : <Send className="size-4" />}
          {publishLabel}
        </Button>
      ) : null}

      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="outline" size="icon" aria-label={t("moreActions")} disabled={pending}><MoreHorizontal className="size-4" /></Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onSelect={() => run(() => duplicateEvent(eventId), t("duplicated"), (d) => router.push(`/dashboard/events/${(d as { id: string }).id}/edit`))}>
            <Copy className="size-4" /> {t("duplicate")}
          </DropdownMenuItem>
          {(status === "published" || status === "pending_approval") && !hasRegistrations ? (
            <DropdownMenuItem onSelect={() => run(() => unpublishEvent(eventId), t("unpublished"))}>
              <EyeOff className="size-4" /> {t("unpublish")}
            </DropdownMenuItem>
          ) : null}
          {canDelete && status !== "cancelled" && !isPast ? (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem variant="destructive" onSelect={() => setDialog("cancel")}><Ban className="size-4" /> {t("cancelEvent")}</DropdownMenuItem>
            </>
          ) : null}
          {canDelete && !hasRegistrations ? (
            <DropdownMenuItem variant="destructive" onSelect={() => setDialog("delete")}><Trash2 className="size-4" /> {t("delete")}</DropdownMenuItem>
          ) : null}
        </DropdownMenuContent>
      </DropdownMenu>

      <AlertDialog open={dialog === "cancel"} onOpenChange={(o) => !o && setDialog(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("cancelTitle")}</AlertDialogTitle>
            <AlertDialogDescription>{status === "published" && hasRegistrations ? t("cancelBodyNotify") : t("cancelBody")}</AlertDialogDescription>
          </AlertDialogHeader>
          <div className="space-y-1.5">
            <Label htmlFor="cancel-reason">{t("cancelReason")}</Label>
            <Textarea id="cancel-reason" rows={3} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("keep")}</AlertDialogCancel>
            <AlertDialogAction className="bg-destructive text-white hover:bg-destructive/90" onClick={(e) => { e.preventDefault(); run(() => cancelEvent(eventId, reason), t("cancelledToast")); }}>
              {pending ? <Loader2 className="size-4 animate-spin" /> : null} {t("cancelConfirm")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={dialog === "delete"} onOpenChange={(o) => !o && setDialog(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("deleteTitle")}</AlertDialogTitle>
            <AlertDialogDescription>{t("deleteBody")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("keep")}</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-white hover:bg-destructive/90"
              onClick={(e) => { e.preventDefault(); run(() => deleteEvent(eventId), t("deleted"), () => router.push("/dashboard/events")); }}
            >
              {t("delete")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
