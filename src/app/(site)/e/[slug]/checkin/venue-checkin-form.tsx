"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { CheckCircle2, Loader2, LogIn, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { feedback } from "@/components/checkin/feedback";
import { Turnstile } from "@/components/turnstile";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { venueCheckIn, walkInCheckIn, type VenueResult } from "@/features/checkin/actions";

type Props = {
  slug: string;
  venueToken: string;
  eventTitle: string;
  orgName: string;
  user: { name: string; email: string } | null;
  allowWalkIns: boolean;
  membersOnly: boolean;
  turnstileSiteKey: string;
};

export function VenueCheckinForm({ slug, venueToken, eventTitle, orgName, user, allowWalkIns, membersOnly, turnstileSiteKey }: Props) {
  const t = useTranslations("venueCheckin");
  const locale = useLocale();
  const [pending, startTransition] = useTransition();
  const [done, setDone] = useState<{ name: string; already: boolean } | null>(null);
  const [mode, setMode] = useState<"identify" | "walkin">("identify");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [name, setName] = useState(user?.name ?? "");
  const [captcha, setCaptcha] = useState<string | null>(null);

  const finish = (res: VenueResult) => {
    if (res.ok) {
      feedback("success");
      setDone({ name: res.name, already: res.already });
    } else {
      feedback("error");
      toast.error(t(`errors.${res.error}`));
    }
  };

  if (done) {
    return (
      <div className="rounded-3xl bg-emerald-700 p-8 text-center text-white shadow-lg animate-in fade-in zoom-in-95">
        <CheckCircle2 className="mx-auto size-24" strokeWidth={2.5} />
        <p className="mt-4 text-3xl font-extrabold">{done.already ? t("alreadyTitle") : t("doneTitle")}</p>
        <p className="mt-2 text-xl font-semibold">{done.name}</p>
        <p className="mt-4 opacity-90">{t("enjoy", { event: eventTitle })}</p>
      </div>
    );
  }

  const header = (
    <div className="mb-6 text-center">
      <p className="text-sm text-muted-foreground">{orgName}</p>
      <h1 className="mt-1 text-2xl font-bold tracking-tight">{eventTitle}</h1>
      <p className="mt-1 text-muted-foreground">{t("subtitle")}</p>
    </div>
  );

  if (mode === "walkin") {
    if (membersOnly && !user) {
      return (
        <div>
          {header}
          <p className="mb-4 text-center text-sm text-muted-foreground">{t("walkInSignIn")}</p>
          <Button asChild className="h-12 w-full"><Link href={`/login?next=${encodeURIComponent(`/e/${slug}/checkin?t=${venueToken}`)}`}><LogIn className="size-4" /> {t("signIn")}</Link></Button>
        </div>
      );
    }
    return (
      <form
        onSubmit={(e) => {
          e.preventDefault();
          startTransition(async () => finish(await walkInCheckIn({ slug, venueToken, name, email: user?.email ?? email, turnstileToken: captcha })));
        }}
        className="space-y-4"
      >
        {header}
        <p className="rounded-xl bg-muted p-3 text-sm">{t("walkInIntro")}</p>
        <div className="space-y-1.5">
          <Label htmlFor="w-name">{t("name")}</Label>
          <Input id="w-name" className="h-12 text-base" autoComplete="name" required value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="w-email">{t("email")}</Label>
          {user ? <p className="rounded-md bg-muted px-3 py-2.5 text-sm">{user.email}</p> : (
            <Input id="w-email" type="email" className="h-12 text-base" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
          )}
        </div>
        {!user ? <Turnstile siteKey={turnstileSiteKey} onToken={setCaptcha} locale={locale} /> : null}
        <Button type="submit" className="h-14 w-full text-lg" disabled={pending}>
          {pending ? <Loader2 className="size-5 animate-spin" /> : <UserPlus className="size-5" />} {t("walkInButton")}
        </Button>
        <button type="button" className="w-full text-sm text-muted-foreground underline-offset-4 hover:underline" onClick={() => setMode("identify")}>{t("haveTicket")}</button>
      </form>
    );
  }

  return (
    <div>
      {header}
      {user ? (
        <div className="space-y-3">
          <p className="text-center">{t("signedInAs", { name: user.name })}</p>
          <Button className="h-14 w-full text-lg" disabled={pending} onClick={() => startTransition(async () => finish(await venueCheckIn({ slug, venueToken })))}>
            {pending ? <Loader2 className="size-5 animate-spin" /> : <CheckCircle2 className="size-5" />} {t("checkMeIn")}
          </Button>
        </div>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            startTransition(async () => finish(await venueCheckIn({ slug, venueToken, email, code })));
          }}
          className="space-y-4"
        >
          <div className="space-y-1.5">
            <Label htmlFor="v-email">{t("email")}</Label>
            <Input id="v-email" type="email" className="h-12 text-base" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="v-code">{t("code")}</Label>
            <Input
              id="v-code"
              className="h-12 text-center font-mono text-xl tracking-[0.3em] uppercase"
              autoComplete="off"
              autoCapitalize="characters"
              maxLength={6}
              required
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
            />
            <p className="text-xs text-muted-foreground">{t("codeHelp")}</p>
          </div>
          <Button type="submit" className="h-14 w-full text-lg" disabled={pending}>
            {pending ? <Loader2 className="size-5 animate-spin" /> : <CheckCircle2 className="size-5" />} {t("checkMeIn")}
          </Button>
          <p className="text-center text-sm text-muted-foreground">
            <Link href={`/login?next=${encodeURIComponent(`/e/${slug}/checkin?t=${venueToken}`)}`} className="underline-offset-4 hover:underline">{t("orSignIn")}</Link>
          </p>
        </form>
      )}
      {allowWalkIns ? (
        <button type="button" className="mt-6 w-full rounded-xl border border-dashed p-3 text-sm font-medium hover:bg-muted" onClick={() => setMode("walkin")}>
          {t("notRegistered")}
        </button>
      ) : null}
    </div>
  );
}
