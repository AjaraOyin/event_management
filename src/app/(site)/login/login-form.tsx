"use client";

import { useState, useTransition } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useTranslations } from "next-intl";
import { Loader2, Mail, MailCheck } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { createClient } from "@/lib/supabase/client";
import { sendMagicLink, verifyEmailCode, type LoginErrorCode } from "./actions";

type Props = {
  next: string;
  initialError: "linkExpired" | null;
  googleEnabled: boolean;
  defaultEmail?: string;
};

const emailForm = z.object({ email: z.email() });

export function LoginForm({ next, initialError, googleEnabled, defaultEmail = "" }: Props) {
  const t = useTranslations("login");
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [pending, startTransition] = useTransition();

  const form = useForm<z.infer<typeof emailForm>>({ resolver: zodResolver(emailForm), defaultValues: { email: defaultEmail } });

  const showError = (code: LoginErrorCode) => toast.error(t(`errors.${code}`));

  const onSend = form.handleSubmit(({ email }) =>
    startTransition(async () => {
      const res = await sendMagicLink({ email, next });
      if (res.ok) setSentTo(email);
      else showError(res.error);
    }),
  );

  const onResend = () =>
    startTransition(async () => {
      if (!sentTo) return;
      const res = await sendMagicLink({ email: sentTo, next });
      if (res.ok) toast.success(t("checkInboxTitle"));
      else showError(res.error);
    });

  const onVerify = (e: React.FormEvent) => {
    e.preventDefault();
    if (!sentTo) return;
    startTransition(async () => {
      // On success the action redirects, so we only get a value back on failure
      const res = await verifyEmailCode({ email: sentTo, code, next });
      if (res && !res.ok) showError(res.error);
    });
  };

  const onGoogle = () =>
    startTransition(async () => {
      const supabase = createClient();
      const redirectTo = new URL("/auth/callback", window.location.origin);
      redirectTo.searchParams.set("next", next);
      const { error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: { redirectTo: redirectTo.toString() },
      });
      if (error) showError("generic");
    });

  if (sentTo) {
    return (
      <div className="rounded-2xl border bg-card p-6 shadow-xs">
        <div className="mb-4 flex size-11 items-center justify-center rounded-xl bg-primary/10 text-primary">
          <MailCheck className="size-6" aria-hidden="true" />
        </div>
        <h2 className="font-semibold">{t("checkInboxTitle")}</h2>
        <p className="mt-1 text-sm text-muted-foreground">{t("checkInboxBody", { email: sentTo })}</p>

        <form onSubmit={onVerify} className="mt-5 space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="code">{t("codeLabel")}</Label>
            <Input
              id="code"
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="\d{6}"
              maxLength={6}
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
              className="h-11 text-center font-mono text-lg tracking-[0.4em]"
              autoFocus
            />
          </div>
          <Button type="submit" className="h-10 w-full" disabled={pending || code.length !== 6}>
            {pending ? <><Loader2 className="size-4 animate-spin" /> {t("verifying")}</> : t("verify")}
          </Button>
        </form>

        <div className="mt-4 flex justify-between gap-2 text-sm">
          <button type="button" className="text-muted-foreground underline-offset-4 hover:underline" onClick={() => { setSentTo(null); setCode(""); }}>
            {t("useDifferentEmail")}
          </button>
          <button type="button" className="font-medium text-primary underline-offset-4 hover:underline" disabled={pending} onClick={onResend}>
            {t("resend")}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {initialError ? (
        <Alert variant="destructive">
          <AlertDescription>{t(`errors.${initialError}`)}</AlertDescription>
        </Alert>
      ) : null}

      <form onSubmit={onSend} className="space-y-3" noValidate>
        <div className="space-y-1.5">
          <Label htmlFor="email">{t("emailLabel")}</Label>
          <Input
            id="email"
            type="email"
            autoComplete="email"
            placeholder={t("emailPlaceholder")}
            className="h-11"
            aria-invalid={Boolean(form.formState.errors.email)}
            aria-describedby={form.formState.errors.email ? "email-error" : undefined}
            {...form.register("email")}
          />
          {form.formState.errors.email ? (
            <p id="email-error" className="text-sm text-destructive">{t("errors.invalidEmail")}</p>
          ) : null}
        </div>
        <Button type="submit" className="h-11 w-full" disabled={pending}>
          {pending ? <><Loader2 className="size-4 animate-spin" /> {t("sending")}</> : <><Mail className="size-4" /> {t("sendLink")}</>}
        </Button>
      </form>

      {googleEnabled ? (
        <>
          <div className="flex items-center gap-3 text-xs text-muted-foreground uppercase">
            <span className="h-px flex-1 bg-border" />
            {t("orDivider")}
            <span className="h-px flex-1 bg-border" />
          </div>
          <Button type="button" variant="outline" className="h-11 w-full" onClick={onGoogle} disabled={pending}>
            <GoogleIcon /> {t("google")}
          </Button>
        </>
      ) : null}
    </div>
  );
}

function GoogleIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-4" aria-hidden="true">
      <path fill="#4285F4" d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.4h6.5a5.6 5.6 0 0 1-2.4 3.6v3h3.9c2.3-2.1 3.5-5.2 3.5-8.7Z" />
      <path fill="#34A853" d="M12 24c3.2 0 6-1.1 8-2.9l-3.9-3c-1.1.7-2.5 1.2-4.1 1.2-3.1 0-5.8-2.1-6.7-5H1.3v3.1A12 12 0 0 0 12 24Z" />
      <path fill="#FBBC05" d="M5.3 14.3a7.2 7.2 0 0 1 0-4.6V6.6h-4a12 12 0 0 0 0 10.8l4-3.1Z" />
      <path fill="#EA4335" d="M12 4.8c1.8 0 3.3.6 4.6 1.8l3.4-3.4A12 12 0 0 0 1.3 6.6l4 3.1c.9-2.9 3.6-4.9 6.7-4.9Z" />
    </svg>
  );
}
