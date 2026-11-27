"use client";

import { useTransition } from "react";
import { useTranslations } from "next-intl";
import { MoreHorizontal, RotateCw, XCircle } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { resendInvite, revokeInvite } from "@/features/team/actions";

export function InviteRowActions({ inviteId, email }: { inviteId: string; email: string }) {
  const t = useTranslations("team");
  const te = useTranslations("errors");
  const [pending, startTransition] = useTransition();

  const run = (fn: () => Promise<{ ok: boolean; error?: string }>, success: string) =>
    startTransition(async () => {
      const res = await fn();
      if (res.ok) toast.success(success);
      else toast.error(te((res.error ?? "generic") as "generic"));
    });

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" aria-label={t("inviteActions", { email })} disabled={pending}>
          <MoreHorizontal className="size-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem onSelect={() => run(() => resendInvite(inviteId), t("resent", { email }))}>
          <RotateCw className="size-4" /> {t("resend")}
        </DropdownMenuItem>
        <DropdownMenuItem variant="destructive" onSelect={() => run(() => revokeInvite(inviteId), t("revoked"))}>
          <XCircle className="size-4" /> {t("revoke")}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
