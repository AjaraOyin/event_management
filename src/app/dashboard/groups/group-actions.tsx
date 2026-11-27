"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { Archive, ArchiveRestore, MoreHorizontal, Pencil, Trash2 } from "lucide-react";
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
import { deleteGroup, setGroupArchived } from "@/features/groups/actions";
import { GroupDialog } from "./group-dialog";

type Group = { id: string; name: string; slug: string; description: string | null; color: string | null; archived: boolean };

export function GroupActions({ group, eventCount, labelOne }: { group: Group; eventCount: number; labelOne: string }) {
  const t = useTranslations("groups");
  const te = useTranslations("errors");
  const [editOpen, setEditOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [pending, startTransition] = useTransition();

  const archive = () =>
    startTransition(async () => {
      const res = await setGroupArchived(group.id, !group.archived);
      if (res.ok) toast.success(group.archived ? t("restored") : t("archivedToast"));
      else toast.error(te(res.error));
    });

  const remove = () =>
    startTransition(async () => {
      const res = await deleteGroup(group.id);
      if (res.ok) toast.success(t("deleted", { name: group.name }));
      else toast.error(res.error === "hasEvents" ? t("hasEvents") : te(res.error));
      setConfirmDelete(false);
    });

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon" aria-label={t("actionsFor", { name: group.name })} disabled={pending}>
            <MoreHorizontal className="size-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onSelect={() => setEditOpen(true)}><Pencil className="size-4" /> {t("edit")}</DropdownMenuItem>
          <DropdownMenuItem onSelect={archive}>
            {group.archived ? <><ArchiveRestore className="size-4" /> {t("restore")}</> : <><Archive className="size-4" /> {t("archive")}</>}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive" onSelect={() => setConfirmDelete(true)}>
            <Trash2 className="size-4" /> {t("delete")}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <GroupDialog mode="edit" labelOne={labelOne} group={group} open={editOpen} onOpenChange={setEditOpen} />

      <AlertDialog open={confirmDelete} onOpenChange={setConfirmDelete}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("deleteTitle", { name: group.name })}</AlertDialogTitle>
            <AlertDialogDescription>
              {eventCount > 0 ? t("deleteBlocked", { count: eventCount }) : t("deleteBody")}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("cancel")}</AlertDialogCancel>
            {eventCount > 0 ? (
              <AlertDialogAction onClick={archive}>{t("archiveInstead")}</AlertDialogAction>
            ) : (
              <AlertDialogAction onClick={remove} className="bg-destructive text-white hover:bg-destructive/90">
                {t("delete")}
              </AlertDialogAction>
            )}
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
