"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { Loader2, MoreHorizontal, Shapes, UserMinus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { removeModerator, setMemberGroups } from "@/features/team/actions";
import { GroupPicker } from "./group-picker";

type Person = { id: string; name: string; role: "admin" | "moderator" };

export function MemberRowActions({
  member,
  currentGroupIds,
  groups,
  groupsLabel,
  ownedEvents,
  heirs,
}: {
  member: Person;
  currentGroupIds: string[];
  groups: { id: string; name: string }[];
  groupsLabel: string;
  ownedEvents: number;
  heirs: Person[];
}) {
  const t = useTranslations("team");
  const te = useTranslations("errors");
  const tr = useTranslations("dashboard.role");
  const [groupsOpen, setGroupsOpen] = useState(false);
  const [removeOpen, setRemoveOpen] = useState(false);
  const [selected, setSelected] = useState(currentGroupIds);
  const defaultHeir = heirs.find((h) => h.role === "admin")?.id ?? heirs[0]?.id ?? "";
  const [heir, setHeir] = useState(defaultHeir);
  const [pending, startTransition] = useTransition();

  const saveGroups = () =>
    startTransition(async () => {
      const res = await setMemberGroups(member.id, selected);
      if (!res.ok) return void toast.error(te(res.error));
      toast.success(t("groupsSaved", { name: member.name }));
      setGroupsOpen(false);
    });

  const remove = () =>
    startTransition(async () => {
      const res = await removeModerator(member.id, heir);
      if (!res.ok) return void toast.error(te(res.error));
      toast.success(t("removed", { name: member.name, count: res.data.movedEvents }));
      setRemoveOpen(false);
    });

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon" aria-label={t("memberActions", { name: member.name })}>
            <MoreHorizontal className="size-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onSelect={() => { setSelected(currentGroupIds); setGroupsOpen(true); }}>
            <Shapes className="size-4" /> {t("assignGroups", { label: groupsLabel.toLowerCase() })}
          </DropdownMenuItem>
          {member.role === "moderator" ? (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem variant="destructive" onSelect={() => setRemoveOpen(true)}>
                <UserMinus className="size-4" /> {t("remove")}
              </DropdownMenuItem>
            </>
          ) : null}
        </DropdownMenuContent>
      </DropdownMenu>

      <Dialog open={groupsOpen} onOpenChange={setGroupsOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t("assignTitle", { name: member.name })}</DialogTitle>
            <DialogDescription>{t("assignDescription", { label: groupsLabel.toLowerCase() })}</DialogDescription>
          </DialogHeader>
          {groups.length ? (
            <GroupPicker idPrefix={`assign-${member.id}`} groups={groups} value={selected} onChange={setSelected} />
          ) : (
            <p className="text-sm text-muted-foreground">{t("noGroupsYet", { label: groupsLabel.toLowerCase() })}</p>
          )}
          <DialogFooter>
            <Button variant="ghost" onClick={() => setGroupsOpen(false)}>{t("cancel")}</Button>
            <Button onClick={saveGroups} disabled={pending}>
              {pending ? <Loader2 className="size-4 animate-spin" /> : null} {t("save")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={removeOpen} onOpenChange={setRemoveOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t("removeTitle", { name: member.name })}</DialogTitle>
            <DialogDescription>{t("removeDescription", { count: ownedEvents })}</DialogDescription>
          </DialogHeader>
          {ownedEvents > 0 ? (
            <div className="space-y-1.5">
              <Label htmlFor={`heir-${member.id}`}>{t("newOwner")}</Label>
              <Select value={heir} onValueChange={setHeir}>
                <SelectTrigger id={`heir-${member.id}`} className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {heirs.map((h) => (
                    <SelectItem key={h.id} value={h.id}>{h.name} · {tr(h.role)}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          ) : null}
          <DialogFooter>
            <Button variant="ghost" onClick={() => setRemoveOpen(false)}>{t("cancel")}</Button>
            <Button variant="destructive" onClick={remove} disabled={pending || !heir}>
              {pending ? <Loader2 className="size-4 animate-spin" /> : null} {t("removeConfirm")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
