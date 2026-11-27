"use client";

import { useState, useTransition } from "react";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useLocale, useTranslations } from "next-intl";
import { Loader2, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { inviteMember } from "@/features/team/actions";
import { GroupPicker } from "./group-picker";

const formSchema = z.object({
  email: z.email(),
  name: z.string().max(160).optional(),
  role: z.enum(["moderator", "admin"]),
  groupIds: z.array(z.string()),
  locale: z.enum(["en", "fr"]),
});
type FormValues = z.infer<typeof formSchema>;

export function InviteDialog({ groups, groupsLabel }: { groups: { id: string; name: string }[]; groupsLabel: string }) {
  const t = useTranslations("team.invite");
  const te = useTranslations("errors");
  const tr = useTranslations("dashboard.role");
  const uiLocale = useLocale() as "en" | "fr";
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();

  const form = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: { email: "", name: "", role: "moderator", groupIds: [], locale: uiLocale },
  });
  const [role, groupIds, emailLocale] = useWatch({ control: form.control, name: ["role", "groupIds", "locale"] });

  const onSubmit = form.handleSubmit((values) =>
    startTransition(async () => {
      const res = await inviteMember(values);
      if (!res.ok) {
        toast.error(te(res.error));
        return;
      }
      toast.success(res.data.status === "emailQueued" ? t("queued", { email: values.email }) : t("sent", { email: values.email }));
      form.reset({ email: "", name: "", role: "moderator", groupIds: [], locale: values.locale });
      setOpen(false);
    }),
  );

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button><UserPlus className="size-4" /> {t("button")}</Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <form onSubmit={onSubmit} noValidate>
          <DialogHeader>
            <DialogTitle>{t("title")}</DialogTitle>
            <DialogDescription>{t("description")}</DialogDescription>
          </DialogHeader>

          <div className="my-6 space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="invite-email">{t("email")}</Label>
              <Input id="invite-email" type="email" autoComplete="off" autoFocus aria-invalid={Boolean(form.formState.errors.email)} {...form.register("email")} />
              {form.formState.errors.email ? <p className="text-sm text-destructive">{te("invalidEmail")}</p> : null}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="invite-name">{t("name")}</Label>
              <Input id="invite-name" autoComplete="off" {...form.register("name")} />
            </div>

            <fieldset className="space-y-2">
              <legend className="text-sm font-medium">{t("role")}</legend>
              <RadioGroup
                value={role}
                onValueChange={(v) => form.setValue("role", v as FormValues["role"])}
                className="grid grid-cols-2 gap-2"
              >
                {(["moderator", "admin"] as const).map((r) => (
                  <Label key={r} htmlFor={`role-${r}`} className="flex cursor-pointer items-start gap-2 rounded-lg border p-3 font-normal has-[[data-state=checked]]:border-primary">
                    <RadioGroupItem id={`role-${r}`} value={r} className="mt-0.5" />
                    <span>
                      <span className="block font-medium">{tr(r)}</span>
                      <span className="block text-xs text-muted-foreground">{t(`roleHelp.${r}`)}</span>
                    </span>
                  </Label>
                ))}
              </RadioGroup>
            </fieldset>

            {role === "moderator" && groups.length > 0 ? (
              <div className="space-y-1.5">
                <span className="text-sm font-medium">{groupsLabel}</span>
                <GroupPicker
                  idPrefix="invite-group"
                  groups={groups}
                  value={groupIds}
                  onChange={(ids) => form.setValue("groupIds", ids)}
                />
              </div>
            ) : null}

            <div className="space-y-1.5">
              <Label htmlFor="invite-locale">{t("emailLanguage")}</Label>
              <Select value={emailLocale} onValueChange={(v) => form.setValue("locale", v as "en" | "fr")}>
                <SelectTrigger id="invite-locale" className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="en">English</SelectItem>
                  <SelectItem value="fr">Français</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => setOpen(false)}>{t("cancel")}</Button>
            <Button type="submit" disabled={pending}>
              {pending ? <Loader2 className="size-4 animate-spin" /> : null} {t("send")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
