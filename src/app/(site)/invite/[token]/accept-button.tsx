"use client";

import { useTransition } from "react";
import { useTranslations } from "next-intl";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { acceptInvite } from "@/features/team/accept";
import { signOut } from "@/lib/auth/actions";

export function AcceptInviteButton({ token }: { token: string }) {
  const t = useTranslations("acceptInvite");
  const [pending, startTransition] = useTransition();

  return (
    <Button
      className="h-11 w-full"
      disabled={pending}
      onClick={() =>
        startTransition(async () => {
          // On success the action redirects to the dashboard
          const res = await acceptInvite(token);
          if (res && !res.ok) toast.error(t(`errors.${res.error}` as "errors.generic"));
        })
      }
    >
      {pending ? <Loader2 className="size-4 animate-spin" /> : null} {t("accept")}
    </Button>
  );
}

/** Wrong account: sign out, then sign back in with the invited address. */
export function SignOutAndSwitch({ loginUrl }: { loginUrl: string }) {
  const t = useTranslations("acceptInvite");
  const [pending, startTransition] = useTransition();
  return (
    <Button variant="outline" className="w-full" disabled={pending} onClick={() => startTransition(() => signOut(loginUrl))}>
      {t("switchAccount")}
    </Button>
  );
}
