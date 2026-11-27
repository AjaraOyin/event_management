"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { createOrganization } from "@/features/platform/actions";
import { slugify } from "@/lib/slug";

export function CreateOrgForm({ timeZones }: { timeZones: string[] }) {
  const t = useTranslations("platform");
  const te = useTranslations("errors");
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [slugTouched, setSlugTouched] = useState(false);
  const [timezone, setTimezone] = useState("Africa/Kigali");
  const [locale, setLocale] = useState<"en" | "fr">("en");
  const [email, setEmail] = useState("");
  const [pending, startTransition] = useTransition();

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    startTransition(async () => {
      const res = await createOrganization({ name, slug, timezone, default_locale: locale, firstAdminEmail: email });
      if (!res.ok) return void toast.error(te(res.error));
      toast.success(res.data.inviteStatus ? t("createdInvited", { name, email }) : t("created", { name }));
      setName(""); setSlug(""); setSlugTouched(false); setEmail("");
    });
  };

  return (
    <form onSubmit={submit} className="space-y-4 rounded-2xl border bg-card p-5 shadow-xs">
      <div className="space-y-1.5">
        <Label htmlFor="new-org-name">{t("name")}</Label>
        <Input id="new-org-name" required value={name} onChange={(e) => { setName(e.target.value); if (!slugTouched) setSlug(slugify(e.target.value)); }} placeholder="CMU Africa" />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="new-org-slug">{t("slug")}</Label>
        <div className="flex items-center rounded-md border focus-within:ring-2 focus-within:ring-ring">
          <span className="pl-3 text-sm text-muted-foreground">/o/</span>
          <Input id="new-org-slug" required value={slug} onChange={(e) => { setSlug(e.target.value); setSlugTouched(true); }} className="border-0 shadow-none focus-visible:ring-0" />
        </div>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="new-org-tz">{t("timezone")}</Label>
          <Select value={timezone} onValueChange={setTimezone}>
            <SelectTrigger id="new-org-tz" className="w-full"><SelectValue /></SelectTrigger>
            <SelectContent className="max-h-72">
              {timeZones.map((tz) => <SelectItem key={tz} value={tz}>{tz.replace(/_/g, " ")}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="new-org-locale">{t("language")}</Label>
          <Select value={locale} onValueChange={(v) => setLocale(v as "en" | "fr")}>
            <SelectTrigger id="new-org-locale" className="w-full"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="en">English</SelectItem>
              <SelectItem value="fr">Français</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="new-org-admin">{t("firstAdmin")}</Label>
        <Input id="new-org-admin" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="admin@school.edu" />
        <p className="text-xs text-muted-foreground">{t("firstAdminHelp")}</p>
      </div>
      <Button type="submit" className="w-full" disabled={pending || !name || !slug}>
        {pending ? <Loader2 className="size-4 animate-spin" /> : null} {t("create")}
      </Button>
    </form>
  );
}
