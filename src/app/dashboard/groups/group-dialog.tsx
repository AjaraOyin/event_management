"use client";

import { useState, useTransition } from "react";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useTranslations } from "next-intl";
import { Loader2, Plus } from "lucide-react";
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
import { Textarea } from "@/components/ui/textarea";
import { createGroup, updateGroup } from "@/features/groups/actions";
import { groupSchema, type GroupInput } from "@/features/groups/schema";
import { slugify } from "@/lib/slug";

const SWATCHES = ["#4F46E5", "#0EA5E9", "#14B8A6", "#22C55E", "#EAB308", "#F97316", "#EF4444", "#EC4899", "#8B5CF6", "#64748B"];

type Props =
  | { mode: "create"; labelOne: string; group?: undefined; open?: undefined; onOpenChange?: undefined }
  | {
      mode: "edit";
      labelOne: string;
      group: { id: string; name: string; slug: string; description: string | null; color: string | null };
      open: boolean;
      onOpenChange: (open: boolean) => void;
    };

export function GroupDialog(props: Props) {
  const t = useTranslations("groups");
  const te = useTranslations("errors");
  const [internalOpen, setInternalOpen] = useState(false);
  const open = props.mode === "edit" ? props.open : internalOpen;
  const setOpen = props.mode === "edit" ? props.onOpenChange : setInternalOpen;
  const [pending, startTransition] = useTransition();
  const [slugTouched, setSlugTouched] = useState(props.mode === "edit");

  const form = useForm<GroupInput>({
    resolver: zodResolver(groupSchema),
    defaultValues: {
      name: props.group?.name ?? "",
      slug: props.group?.slug ?? "",
      description: props.group?.description ?? "",
      color: props.group?.color ?? SWATCHES[0],
    },
  });
  const color = useWatch({ control: form.control, name: "color" });

  const onSubmit = form.handleSubmit((values) =>
    startTransition(async () => {
      const res = props.mode === "edit" ? await updateGroup(props.group.id, values) : await createGroup(values);
      if (!res.ok) {
        if (res.error === "slugTaken") form.setError("slug", { message: te("slugTaken") });
        else toast.error(te(res.error));
        return;
      }
      toast.success(props.mode === "edit" ? t("saved") : t("created", { name: values.name }));
      setOpen(false);
      if (props.mode === "create") {
        form.reset();
        setSlugTouched(false);
      }
    }),
  );

  const title = props.mode === "edit" ? t("editTitle", { label: props.labelOne }) : t("createTitle", { label: props.labelOne });

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      {props.mode === "create" ? (
        <DialogTrigger asChild>
          <Button><Plus className="size-4" /> {t("new", { label: props.labelOne })}</Button>
        </DialogTrigger>
      ) : null}
      <DialogContent className="sm:max-w-md">
        <form onSubmit={onSubmit} noValidate>
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription>{t("dialogDescription")}</DialogDescription>
          </DialogHeader>

          <div className="my-6 space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="group-name">{t("fields.name")}</Label>
              <Input
                id="group-name"
                autoFocus
                aria-invalid={Boolean(form.formState.errors.name)}
                {...form.register("name", {
                  onChange: (e) => {
                    if (!slugTouched) form.setValue("slug", slugify(e.target.value));
                  },
                })}
              />
              {form.formState.errors.name ? <p className="text-sm text-destructive">{t("errors.name")}</p> : null}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="group-slug">{t("fields.slug")}</Label>
              <Input
                id="group-slug"
                aria-invalid={Boolean(form.formState.errors.slug)}
                {...form.register("slug", { onChange: () => setSlugTouched(true) })}
              />
              <p className="text-xs text-muted-foreground">{t("fields.slugHelp")}</p>
              {form.formState.errors.slug ? (
                <p className="text-sm text-destructive">{form.formState.errors.slug.message || t("errors.slug")}</p>
              ) : null}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="group-description">{t("fields.description")}</Label>
              <Textarea id="group-description" rows={3} {...form.register("description")} />
            </div>

            <fieldset className="space-y-2">
              <legend className="text-sm font-medium">{t("fields.color")}</legend>
              <div className="flex flex-wrap gap-2">
                {SWATCHES.map((c) => (
                  <button
                    key={c}
                    type="button"
                    aria-label={c}
                    aria-pressed={color === c}
                    onClick={() => form.setValue("color", c)}
                    className="size-8 rounded-full ring-offset-2 ring-offset-background transition focus-visible:outline-2 aria-pressed:ring-2 aria-pressed:ring-foreground"
                    style={{ backgroundColor: c }}
                  />
                ))}
              </div>
            </fieldset>
          </div>

          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => setOpen(false)}>{t("cancel")}</Button>
            <Button type="submit" disabled={pending}>
              {pending ? <Loader2 className="size-4 animate-spin" /> : null}
              {props.mode === "edit" ? t("save") : t("create")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
