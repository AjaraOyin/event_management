"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import { useTranslations } from "next-intl";
import { ImageUp, Loader2, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { setLogo, updateSettings } from "@/features/settings/actions";
import { splitDomains, type SettingsInput } from "@/features/settings/schema";
import { contrastRatio } from "@/lib/brand";
import { createClient } from "@/lib/supabase/client";

type Settings = Required<Pick<SettingsInput, "name" | "primary_color" | "timezone" | "default_locale" | "default_registration_mode" | "require_event_approval" | "is_public">> & {
  allowed_email_domains: string[];
  group_label_singular: { en: string; fr: string };
  group_label_plural: { en: string; fr: string };
};

const MODES = ["members_only", "email_verified", "open"] as const;

function Section({ title, description, children }: { title: string; description?: string; children: React.ReactNode }) {
  return (
    <section className="grid gap-6 border-b py-8 first:pt-0 last:border-b-0 md:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
      <div>
        <h2 className="font-semibold">{title}</h2>
        {description ? <p className="mt-1 text-sm text-muted-foreground">{description}</p> : null}
      </div>
      <div className="space-y-5">{children}</div>
    </section>
  );
}

export function SettingsForm({
  orgId,
  logoUrl,
  initial,
  timeZones,
  quota,
}: {
  orgId: string;
  logoUrl: string | null;
  initial: Settings;
  timeZones: string[];
  quota: { sent: number; limit: number; remaining: number };
}) {
  const t = useTranslations("settings");
  const te = useTranslations("errors");
  const router = useRouter();
  const [values, setValues] = useState(initial);
  const [domainsText, setDomainsText] = useState(initial.allowed_email_domains.join("\n"));
  const [logo, setLogoState] = useState(logoUrl);
  const [pending, startTransition] = useTransition();
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const set = <K extends keyof Settings>(key: K, v: Settings[K]) => setValues((s) => ({ ...s, [key]: v }));
  const lowContrast = /^#[0-9a-f]{6}$/i.test(values.primary_color) && contrastRatio(values.primary_color, "#ffffff") < 3 && contrastRatio(values.primary_color, "#000000") < 3;

  const save = (e: React.FormEvent) => {
    e.preventDefault();
    startTransition(async () => {
      const res = await updateSettings({ ...values, allowed_email_domains: splitDomains(domainsText) });
      if (!res.ok) {
        const field = res.fields ? Object.keys(res.fields)[0] : null;
        toast.error(field ? t("invalidField", { field: t(`fieldNames.${field}` as "fieldNames.name") }) : te(res.error));
        return;
      }
      toast.success(t("saved"));
      router.refresh();
    });
  };

  const uploadLogo = async (file: File | undefined) => {
    if (!file) return;
    if (!["image/png", "image/jpeg", "image/webp", "image/svg+xml"].includes(file.type)) return void toast.error(t("logoType"));
    if (file.size > 2 * 1024 * 1024) return void toast.error(t("logoSize"));
    setUploading(true);
    try {
      const supabase = createClient();
      const ext = file.name.split(".").pop()?.toLowerCase().replace(/[^a-z0-9]/g, "") || "png";
      const path = `${orgId}/logo-${Date.now()}.${ext}`;
      const { error } = await supabase.storage.from("org-assets").upload(path, file, { cacheControl: "31536000", upsert: false });
      if (error) throw error;
      const { data } = supabase.storage.from("org-assets").getPublicUrl(path);
      const res = await setLogo(data.publicUrl);
      if (!res.ok) throw new Error(res.error);
      setLogoState(data.publicUrl);
      toast.success(t("logoSaved"));
      router.refresh();
    } catch {
      toast.error(t("logoFailed"));
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const removeLogo = () =>
    startTransition(async () => {
      const res = await setLogo(null);
      if (res.ok) {
        setLogoState(null);
        router.refresh();
      } else toast.error(te(res.error));
    });

  return (
    <form onSubmit={save} className="max-w-4xl">
      <Section title={t("branding.title")} description={t("branding.description")}>
        <div className="space-y-1.5">
          <Label htmlFor="org-name">{t("fieldNames.name")}</Label>
          <Input id="org-name" value={values.name} onChange={(e) => set("name", e.target.value)} />
        </div>

        <div className="space-y-2">
          <span className="text-sm font-medium">{t("branding.logo")}</span>
          <div className="flex items-center gap-4">
            <div className="flex size-16 items-center justify-center overflow-hidden rounded-xl border bg-muted">
              {logo ? <Image src={logo} alt="" width={64} height={64} className="size-16 object-cover" unoptimized /> : <ImageUp className="size-6 text-muted-foreground" />}
            </div>
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="outline" onClick={() => fileRef.current?.click()} disabled={uploading}>
                {uploading ? <Loader2 className="size-4 animate-spin" /> : <ImageUp className="size-4" />} {t("branding.upload")}
              </Button>
              {logo ? (
                <Button type="button" variant="ghost" onClick={removeLogo} disabled={pending}>
                  <Trash2 className="size-4" /> {t("branding.removeLogo")}
                </Button>
              ) : null}
            </div>
            <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" className="sr-only" aria-label={t("branding.upload")} onChange={(e) => uploadLogo(e.target.files?.[0])} />
          </div>
          <p className="text-xs text-muted-foreground">{t("branding.logoHelp")}</p>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="org-color">{t("fieldNames.primary_color")}</Label>
          <div className="flex items-center gap-3">
            <input
              id="org-color"
              type="color"
              value={values.primary_color}
              onChange={(e) => set("primary_color", e.target.value.toUpperCase())}
              className="h-10 w-14 cursor-pointer rounded-md border bg-transparent p-1"
            />
            <Input
              aria-label={t("fieldNames.primary_color")}
              value={values.primary_color}
              onChange={(e) => set("primary_color", e.target.value)}
              className="w-32 font-mono uppercase"
              maxLength={7}
            />
            <span className="rounded-md px-3 py-1.5 text-sm font-medium" style={{ background: values.primary_color, color: contrastRatio(values.primary_color, "#ffffff") >= contrastRatio(values.primary_color, "#000000") ? "#fff" : "#000" }}>
              {t("branding.preview")}
            </span>
          </div>
          {lowContrast ? <p className="text-xs text-amber-600 dark:text-amber-400">{t("branding.lowContrast")}</p> : null}
        </div>
      </Section>

      <Section title={t("regional.title")} description={t("regional.description")}>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="org-tz">{t("fieldNames.timezone")}</Label>
            <Select value={values.timezone} onValueChange={(v) => set("timezone", v)}>
              <SelectTrigger id="org-tz" className="w-full"><SelectValue /></SelectTrigger>
              <SelectContent className="max-h-72">
                {timeZones.map((tz) => <SelectItem key={tz} value={tz}>{tz.replace(/_/g, " ")}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="org-locale">{t("fieldNames.default_locale")}</Label>
            <Select value={values.default_locale} onValueChange={(v) => set("default_locale", v as "en" | "fr")}>
              <SelectTrigger id="org-locale" className="w-full"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="en">English</SelectItem>
                <SelectItem value="fr">Français</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
      </Section>

      <Section title={t("groups.title")} description={t("groups.description")}>
        <div className="grid gap-4 sm:grid-cols-2">
          {(["en", "fr"] as const).map((l) => (
            <div key={l} className="space-y-3 rounded-xl border p-4">
              <span className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{l === "en" ? "English" : "Français"}</span>
              <div className="space-y-1.5">
                <Label htmlFor={`gl-one-${l}`}>{t("groups.singular")}</Label>
                <Input id={`gl-one-${l}`} value={values.group_label_singular[l]} onChange={(e) => set("group_label_singular", { ...values.group_label_singular, [l]: e.target.value })} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor={`gl-many-${l}`}>{t("groups.plural")}</Label>
                <Input id={`gl-many-${l}`} value={values.group_label_plural[l]} onChange={(e) => set("group_label_plural", { ...values.group_label_plural, [l]: e.target.value })} />
              </div>
            </div>
          ))}
        </div>
      </Section>

      <Section title={t("registration.title")} description={t("registration.description")}>
        <RadioGroup value={values.default_registration_mode} onValueChange={(v) => set("default_registration_mode", v as Settings["default_registration_mode"])} className="gap-2">
          {MODES.map((m) => (
            <Label key={m} htmlFor={`mode-${m}`} className="flex cursor-pointer items-start gap-3 rounded-xl border p-4 font-normal has-[[data-state=checked]]:border-primary has-[[data-state=checked]]:bg-primary/5">
              <RadioGroupItem id={`mode-${m}`} value={m} className="mt-0.5" />
              <span>
                <span className="block font-medium">{t(`registration.modes.${m}.title`)}</span>
                <span className="mt-0.5 block text-sm text-muted-foreground">{t(`registration.modes.${m}.body`)}</span>
              </span>
            </Label>
          ))}
        </RadioGroup>

        <div className="space-y-1.5">
          <Label htmlFor="org-domains">{t("fieldNames.allowed_email_domains")}</Label>
          <Textarea id="org-domains" rows={3} value={domainsText} onChange={(e) => setDomainsText(e.target.value)} placeholder="andrew.cmu.edu" className="font-mono text-sm" />
          <p className="text-xs text-muted-foreground">{t("registration.domainsHelp")}</p>
        </div>
      </Section>

      <Section title={t("publishing.title")}>
        <div className="flex items-start justify-between gap-4">
          <div>
            <Label htmlFor="org-approval">{t("fieldNames.require_event_approval")}</Label>
            <p className="mt-1 text-sm text-muted-foreground">{t("publishing.approvalHelp")}</p>
          </div>
          <Switch id="org-approval" checked={values.require_event_approval} onCheckedChange={(v) => set("require_event_approval", v)} />
        </div>
        <div className="flex items-start justify-between gap-4">
          <div>
            <Label htmlFor="org-public">{t("fieldNames.is_public")}</Label>
            <p className="mt-1 text-sm text-muted-foreground">{t("publishing.publicHelp")}</p>
          </div>
          <Switch id="org-public" checked={values.is_public} onCheckedChange={(v) => set("is_public", v)} />
        </div>
      </Section>

      <Section title={t("email.title")} description={t("email.description")}>
        <div>
          <div className="flex justify-between text-sm">
            <span>{t("email.usage", { sent: quota.sent, limit: quota.limit })}</span>
            <span className="text-muted-foreground">{t("email.remaining", { count: quota.remaining })}</span>
          </div>
          <div className="mt-2 h-2 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuemin={0} aria-valuemax={quota.limit} aria-valuenow={quota.sent} aria-label={t("email.title")}>
            <div
              className={quota.remaining < quota.limit * 0.2 ? "h-full bg-amber-500" : "h-full bg-primary"}
              style={{ width: `${Math.min((quota.sent / quota.limit) * 100, 100)}%` }}
            />
          </div>
        </div>
      </Section>

      <div className="sticky bottom-0 -mx-4 flex justify-end border-t bg-background/90 px-4 py-4 backdrop-blur">
        <Button type="submit" disabled={pending}>
          {pending ? <Loader2 className="size-4 animate-spin" /> : null} {t("save")}
        </Button>
      </div>
    </form>
  );
}
