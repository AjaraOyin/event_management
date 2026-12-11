"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { CheckCircle2, Loader2, LogIn, MailCheck } from "lucide-react";
import { toast } from "sonner";
import { Turnstile } from "@/components/turnstile";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Textarea } from "@/components/ui/textarea";
import { registerForEvent, resendVerificationCode, verifyRegistrationCode } from "@/features/registration/actions";

export type FormQuestion = { id: string; label: string; help_text: string | null; type: string; options: string[]; required: boolean };

type Props = {
  eventId: string;
  slug: string;
  mode: "members_only" | "email_verified" | "open";
  isFull: boolean;
  questions: FormQuestion[];
  user: { name: string; email: string } | null;
  allowedDomains: string[];
  turnstileSiteKey: string;
};

/** DOM id of a field from its error key ("name", "email", "answers.<question id>"). */
function fieldId(key: string) {
  if (key === "name") return "reg-name";
  if (key === "email") return "reg-email";
  return `q-${key.replace(/^answers\./, "")}`;
}

export function RegisterForm({ eventId, slug, mode, isFull, questions, user, allowedDomains, turnstileSiteKey }: Props) {
  const t = useTranslations("public.registerForm");
  const locale = useLocale();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [name, setName] = useState(user?.name ?? "");
  const [email, setEmail] = useState(user?.email ?? "");
  const [answers, setAnswers] = useState<Record<string, unknown>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [captcha, setCaptcha] = useState<string | null>(null);
  const [captchaReset, setCaptchaReset] = useState(0);
  const [stage, setStage] = useState<{ kind: "form" } | { kind: "code"; registrationId: string; email: string } | { kind: "already"; email: string }>({ kind: "form" });
  const [code, setCode] = useState("");

  if (mode === "members_only" && !user) {
    return (
      <div className="space-y-3">
        <p className="text-sm text-muted-foreground">
          {allowedDomains.length ? t("membersOnlyDomains", { domains: allowedDomains.map((d) => `@${d}`).join(", ") }) : t("membersOnly")}
        </p>
        <Button asChild className="h-11 w-full">
          <Link href={`/login?next=${encodeURIComponent(`/e/${slug}#register`)}`}><LogIn className="size-4" /> {t("signInToRegister")}</Link>
        </Button>
      </div>
    );
  }

  const setAnswer = (id: string, v: unknown) => setAnswers((a) => ({ ...a, [id]: v }));
  const needsCaptcha = !user;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const local: Record<string, string> = {};
    if (!name.trim()) local.name = t("errors.required");
    if (!user && !/^\S+@\S+\.\S+$/.test(email)) local.email = t("errors.email");
    for (const q of questions) {
      const v = answers[q.id];
      const empty = v === undefined || v === "" || (Array.isArray(v) && v.length === 0) || (q.type === "checkbox" && v !== true);
      if (q.required && empty) local[`answers.${q.id}`] = t("errors.required");
    }
    setErrors(local);
    const firstInvalid = Object.keys(local)[0];
    if (firstInvalid) {
      // Move keyboard and screen-reader users straight to the first problem
      requestAnimationFrame(() => {
        const el = document.getElementById(fieldId(firstInvalid));
        // groups (choices) aren't focusable themselves: focus their first option
        (el?.querySelector<HTMLElement>("button, input, textarea") ?? el)?.focus();
      });
      return void toast.error(t("errors.fix"));
    }
    if (needsCaptcha && !captcha) return void toast.error(t("errors.captcha"));

    startTransition(async () => {
      const res = await registerForEvent({ eventId, name, email, answers, turnstileToken: captcha });
      setCaptchaReset((n) => n + 1);
      if (!res.ok) {
        if (res.fields) setErrors(Object.fromEntries(Object.keys(res.fields).map((k) => [k, t("errors.invalid")])));
        return void toast.error(t(`errors.${res.error}`));
      }
      if (res.status === "pending_verification") setStage({ kind: "code", registrationId: res.registrationId, email: res.email });
      else if (res.status === "already") setStage({ kind: "already", email: res.email });
      else {
        toast.success(res.status === "waitlisted" ? t("waitlisted") : t("confirmed"));
        router.push(res.ticketUrl);
      }
    });
  };

  const verify = (e: React.FormEvent) => {
    e.preventDefault();
    if (stage.kind !== "code") return;
    startTransition(async () => {
      const res = await verifyRegistrationCode(stage.registrationId, code);
      if (!res.ok) return void toast.error(t(`codeErrors.${res.error}`));
      if (res.status === "cancelled") return void toast.error(t("errors.full"));
      toast.success(res.status === "waitlisted" ? t("waitlisted") : t("confirmed"));
      router.push(res.ticketUrl);
    });
  };

  if (stage.kind === "already") {
    return (
      <div className="flex gap-3 rounded-xl bg-primary/5 p-4 text-sm">
        <MailCheck className="mt-0.5 size-5 shrink-0 text-primary" />
        <p>{t("already", { email: stage.email })}</p>
      </div>
    );
  }

  if (stage.kind === "code") {
    return (
      <form onSubmit={verify} className="space-y-3">
        <div className="flex gap-3 rounded-xl bg-primary/5 p-4 text-sm">
          <MailCheck className="mt-0.5 size-5 shrink-0 text-primary" />
          <p>{t("checkEmail", { email: stage.email })}</p>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="reg-code">{t("code")}</Label>
          <Input
            id="reg-code"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
            className="h-12 text-center font-mono text-xl tracking-[0.5em]"
            autoFocus
          />
        </div>
        <Button type="submit" className="h-11 w-full" disabled={pending || code.length !== 6}>
          {pending ? <Loader2 className="size-4 animate-spin" /> : <CheckCircle2 className="size-4" />} {t("confirm")}
        </Button>
        <button
          type="button"
          className="w-full text-center text-sm text-muted-foreground underline-offset-4 hover:underline"
          disabled={pending}
          onClick={() =>
            startTransition(async () => {
              const r = await resendVerificationCode(stage.registrationId);
              if (r.ok) toast.success(t("codeResent"));
              else toast.error(t(r.error === "rateLimited" ? "errors.rateLimited" : "errors.generic"));
            })
          }
        >
          {t("resendCode")}
        </button>
      </form>
    );
  }

  /** Error and help texts are linked to their field (aria-describedby) so they're read when the field gets focus. */
  const err = (k: string) => (errors[k] ? <p id={`${fieldId(k)}-error`} className="text-sm text-destructive" role="alert">{errors[k]}</p> : null);
  const describedBy = (k: string, hasHelp = false) =>
    [hasHelp ? `${fieldId(k)}-help` : null, errors[k] ? `${fieldId(k)}-error` : null].filter(Boolean).join(" ") || undefined;
  const required = <span className="text-destructive" aria-hidden="true"> *</span>;

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <div className="space-y-1.5">
        <Label htmlFor="reg-name">{t("name")}</Label>
        <Input id="reg-name" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} aria-required="true" aria-invalid={Boolean(errors.name)} aria-describedby={describedBy("name")} />
        {err("name")}
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="reg-email">{t("email")}</Label>
        {user ? (
          <Input id="reg-email" type="email" value={user.email} readOnly className="bg-muted" />
        ) : (
          <Input id="reg-email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} aria-required="true" aria-invalid={Boolean(errors.email)} aria-describedby={describedBy("email", mode === "email_verified")} />
        )}
        {mode === "email_verified" && !user ? <p id="reg-email-help" className="text-xs text-muted-foreground">{t("codeHint")}</p> : null}
        {err("email")}
      </div>

      {questions.map((q) => {
        const key = `answers.${q.id}`;
        const id = fieldId(key);
        const value = answers[q.id];
        const isGroup = q.type === "single_choice" || q.type === "multiple_choice";
        const labelText = (
          <>
            {q.label}
            {q.required ? required : <span className="font-normal text-muted-foreground"> ({t("optional")})</span>}
          </>
        );
        // Choice questions are groups: the question text names the group (a <label for> can't point at a div)
        const label = isGroup
          ? <p id={`${id}-label`} className="text-sm leading-none font-medium">{labelText}</p>
          : <Label htmlFor={id}>{labelText}</Label>;
        const a11y = {
          "aria-required": q.required ? ("true" as const) : undefined,
          "aria-invalid": Boolean(errors[key]),
          "aria-describedby": describedBy(key, Boolean(q.help_text)),
        };
        return (
          <div key={q.id} className="space-y-1.5">
            {q.type === "checkbox" ? (
              <label htmlFor={id} className="flex items-start gap-2.5 text-sm">
                <Checkbox id={id} checked={value === true} onCheckedChange={(c) => setAnswer(q.id, c === true)} className="mt-0.5" {...a11y} />
                <span>{q.label}{q.required ? required : null}</span>
              </label>
            ) : (
              label
            )}
            {q.help_text ? <p id={`${id}-help`} className="text-xs text-muted-foreground">{q.help_text}</p> : null}
            {q.type === "short_text" ? <Input id={id} value={(value as string) ?? ""} onChange={(e) => setAnswer(q.id, e.target.value)} maxLength={500} {...a11y} /> : null}
            {q.type === "long_text" ? <Textarea id={id} rows={3} value={(value as string) ?? ""} onChange={(e) => setAnswer(q.id, e.target.value)} maxLength={3000} {...a11y} /> : null}
            {q.type === "number" ? <Input id={id} type="number" inputMode="decimal" value={(value as string) ?? ""} onChange={(e) => setAnswer(q.id, e.target.value)} {...a11y} /> : null}
            {q.type === "single_choice" ? (
              <RadioGroup id={id} value={(value as string) ?? ""} onValueChange={(v) => setAnswer(q.id, v)} className="gap-1.5" aria-labelledby={`${id}-label`} {...a11y}>
                {q.options.map((o) => (
                  <label key={o} className="flex items-center gap-2 text-sm"><RadioGroupItem value={o} /> {o}</label>
                ))}
              </RadioGroup>
            ) : null}
            {q.type === "multiple_choice" ? (
              <div id={id} role="group" className="space-y-1.5" aria-labelledby={`${id}-label`} aria-describedby={a11y["aria-describedby"]}>
                {q.options.map((o) => {
                  const list = (value as string[]) ?? [];
                  return (
                    <label key={o} className="flex items-center gap-2 text-sm">
                      <Checkbox checked={list.includes(o)} onCheckedChange={(c) => setAnswer(q.id, c ? [...list, o] : list.filter((x) => x !== o))} /> {o}
                    </label>
                  );
                })}
              </div>
            ) : null}
            {err(`answers.${q.id}`)}
          </div>
        );
      })}

      {needsCaptcha ? <Turnstile siteKey={turnstileSiteKey} onToken={setCaptcha} locale={locale} resetKey={captchaReset} /> : null}

      <Button type="submit" className="h-11 w-full text-base" disabled={pending}>
        {pending ? <Loader2 className="size-4 animate-spin" /> : null}
        {isFull ? t("joinWaitlist") : t("submit")}
      </Button>
      <p className="text-center text-xs text-muted-foreground">{t("privacy")}</p>
    </form>
  );
}
