"use client";

import { cloneElement, isValidElement, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Controller, useFieldArray, useForm, useWatch, type FieldErrors } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useTranslations } from "next-intl";
import { ArrowDown, ArrowUp, Globe, Languages, Loader2, MapPin, MonitorSmartphone, Plus, Send, Sparkles, Trash2, Video } from "lucide-react";
import { toast } from "sonner";
import { CoverUpload } from "@/components/events/cover-upload";
import { RichTextEditor } from "@/components/events/rich-text-editor";
import { TagsInput } from "@/components/events/tags-input";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { createEvent, updateEvent } from "@/features/events/actions";
import { improveDescription, suggestTags, translateContent } from "@/features/events/ai-actions";
import { eventFormSchema, MAX_QUESTIONS, QUESTION_TYPES, type EventFormParsed, type EventFormValues } from "@/features/events/schema";
import { cn } from "@/lib/utils";

type Props = {
  mode: "create" | "edit";
  eventId?: string;
  orgId: string;
  groups: { id: string; name: string }[];
  timeZones: string[];
  defaults: EventFormValues;
  /** registrants exist: warn that time/place changes notify them */
  hasRegistrants?: boolean;
  requiresApproval: boolean;
  /** Gemini key configured: show the ✨ helpers */
  aiEnabled?: boolean;
};

function Section({ id, title, description, children }: { id: string; title: string; description?: string; children: React.ReactNode }) {
  return (
    <section aria-labelledby={id} className="rounded-2xl border bg-card p-5 shadow-xs sm:p-6">
      <h2 id={id} className="font-semibold">{title}</h2>
      {description ? <p className="mt-1 text-sm text-muted-foreground">{description}</p> : null}
      <div className="mt-5 space-y-5">{children}</div>
    </section>
  );
}

function Field({ label, htmlFor, error, help, children, className }: { label: string; htmlFor: string; error?: string; help?: string; children: React.ReactNode; className?: string }) {
  // Link help/error text to the control so screen readers read it on focus
  const describedBy = [help && !error ? `${htmlFor}-help` : null, error ? `${htmlFor}-error` : null].filter(Boolean).join(" ") || undefined;
  const control = describedBy && isValidElement<{ "aria-describedby"?: string }>(children)
    ? cloneElement(children, { "aria-describedby": describedBy })
    : children;
  return (
    <div className={cn("space-y-1.5", className)}>
      <Label htmlFor={htmlFor}>{label}</Label>
      {control}
      {help && !error ? <p id={`${htmlFor}-help`} className="text-xs text-muted-foreground">{help}</p> : null}
      {error ? <p id={`${htmlFor}-error`} className="text-sm text-destructive" role="alert">{error}</p> : null}
    </div>
  );
}

export function EventForm({ mode, eventId, orgId, groups, timeZones, defaults, hasRegistrants, requiresApproval, aiEnabled }: Props) {
  const t = useTranslations("eventForm");
  const te = useTranslations("errors");
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [showTranslation, setShowTranslation] = useState(Boolean(defaults.translation_title));

  const form = useForm<EventFormValues, unknown, EventFormParsed>({ resolver: zodResolver(eventFormSchema), defaultValues: defaults, mode: "onTouched" });
  const { register, control, formState: { errors } } = form;
  const questions = useFieldArray({ control, name: "questions", keyName: "key" });
  const [locationType, contentLocale, capacity, regMode, watchedQuestions] = useWatch({
    control,
    name: ["location_type", "content_locale", "capacity", "registration_mode", "questions"],
  });
  const otherLocale = contentLocale === "en" ? "fr" : "en";

  // ---- ✨ AI helpers (only event text is sent to Gemini) ----
  const [aiBusy, setAiBusy] = useState<null | "improve" | "tags" | "translate">(null);
  const [suggested, setSuggested] = useState<string[]>([]);
  // the rich-text editors read `value` once, so remount them after AI writes into them
  const [descKey, setDescKey] = useState(0);
  const draft = () => {
    const v = form.getValues();
    return { title: v.title ?? "", descriptionHtml: v.description_html ?? "", category: v.category || null, tags: v.tags ?? [], locale: v.content_locale };
  };
  async function runAi<T>(kind: "improve" | "tags" | "translate", call: () => Promise<{ ok: true; data: T } | { ok: false; error: string }>, done: (data: T) => void) {
    setAiBusy(kind);
    try {
      const res = await call();
      if (!res.ok) toast.error(te(res.error as "generic"));
      else done(res.data);
    } finally {
      setAiBusy(null);
    }
  }
  const onImprove = () =>
    runAi("improve", () => improveDescription(draft()), ({ html }) => {
      const previous = form.getValues("description_html") ?? "";
      form.setValue("description_html", html, { shouldDirty: true });
      setDescKey((k) => k + 1);
      toast.success(t("ai.improved"), {
        action: { label: t("ai.undo"), onClick: () => { form.setValue("description_html", previous, { shouldDirty: true }); setDescKey((k) => k + 1); } },
      });
    });
  const onSuggestTags = () =>
    runAi("tags", () => suggestTags(draft()), ({ tags }) => {
      setSuggested(tags);
      if (!tags.length) toast.info(t("ai.noNewTags"));
    });
  const addTag = (tag: string) => {
    const tags = form.getValues("tags") ?? [];
    if (tags.length >= 10 || tags.includes(tag)) return;
    form.setValue("tags", [...tags, tag], { shouldDirty: true });
    setSuggested((s) => s.filter((x) => x !== tag));
  };
  const onTranslate = () =>
    runAi(
      "translate",
      () => {
        const v = form.getValues();
        return translateContent({ title: v.title ?? "", descriptionHtml: v.description_html ?? "", from: v.content_locale, to: otherLocale });
      },
      ({ title, html }) => {
        form.setValue("translation_title", title, { shouldDirty: true });
        form.setValue("translation_description_html", html, { shouldDirty: true });
        setShowTranslation(true);
        setDescKey((k) => k + 1);
        toast.success(t("ai.translated"));
      },
    );

  const err = (msg?: string) => {
    if (!msg) return undefined;
    const key = `errors.${msg}` as "errors.required";
    return t.has(key) ? t(key) : t("errors.invalid");
  };

  const submit = (publish: boolean) =>
    form.handleSubmit(
      (values) =>
        startTransition(async () => {
          // the server re-validates everything; we send the raw input shape
          const raw = form.getValues();
          const res = mode === "edit" && eventId ? await updateEvent(eventId, raw) : await createEvent(raw, publish);
          if (!res.ok) {
            if (res.fields) for (const [path, msg] of Object.entries(res.fields)) form.setError(path as keyof EventFormValues, { message: msg });
            toast.error(te(res.error));
            return;
          }
          void values;
          if (mode === "edit") {
            toast.success(t("saved"));
            router.push(`/dashboard/events/${eventId}`);
          } else {
            const id = (res.data as { id: string }).id;
            toast.success(publish ? (requiresApproval ? t("submittedForApproval") : t("published")) : t("draftSaved"));
            router.push(`/dashboard/events/${id}`);
          }
          router.refresh();
        }),
      (fieldErrors: FieldErrors<EventFormValues>) => {
        toast.error(t("fixErrors"));
        const first = Object.keys(fieldErrors)[0];
        document.getElementById(`f-${first}`)?.focus();
      },
    )();

  return (
    <form onSubmit={(e) => { e.preventDefault(); submit(false); }} noValidate className="mx-auto max-w-3xl space-y-6 pb-6">
      <Section id="s-basics" title={t("sections.basics")}>
        <Field label={t("fields.title")} htmlFor="f-title" error={err(errors.title?.message)}>
          <Input id="f-title" {...register("title")} aria-invalid={Boolean(errors.title)} placeholder={t("placeholders.title")} />
        </Field>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label={t("fields.group")} htmlFor="f-group_id" error={err(errors.group_id?.message)}>
            <Controller
              control={control}
              name="group_id"
              render={({ field }) => (
                <Select value={field.value} onValueChange={field.onChange}>
                  <SelectTrigger id="f-group_id" className="w-full" aria-invalid={Boolean(errors.group_id)}><SelectValue placeholder={t("placeholders.group")} /></SelectTrigger>
                  <SelectContent>{groups.map((g) => <SelectItem key={g.id} value={g.id}>{g.name}</SelectItem>)}</SelectContent>
                </Select>
              )}
            />
          </Field>
          <Field label={t("fields.category")} htmlFor="f-category" help={t("help.category")}>
            <Input id="f-category" {...register("category")} list="category-suggestions" />
            <datalist id="category-suggestions">
              {["Workshop", "Talk", "Social", "Competition", "Hackathon", "Performance", "Sports", "Career", "Conference"].map((c) => <option key={c} value={c} />)}
            </datalist>
          </Field>
        </div>
        <Field label={t("fields.tags")} htmlFor="f-tags" help={t("help.tags")}>
          <Controller control={control} name="tags" render={({ field }) => <TagsInput id="f-tags" value={field.value ?? []} onChange={field.onChange} />} />
        </Field>
        {aiEnabled ? (
          <div className="-mt-2 flex flex-wrap items-center gap-2">
            <Button type="button" variant="ghost" size="sm" onClick={onSuggestTags} disabled={aiBusy !== null}>
              {aiBusy === "tags" ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />} {t("ai.suggestTags")}
            </Button>
            {suggested.map((tag) => (
              <button key={tag} type="button" onClick={() => addTag(tag)} className="rounded-full border border-dashed px-2.5 py-0.5 text-xs hover:border-primary hover:text-primary" aria-label={t("ai.addTag", { tag })}>
                + {tag}
              </button>
            ))}
          </div>
        ) : null}
        <div className="space-y-1.5">
          <span className="text-sm font-medium">{t("fields.cover")}</span>
          <Controller control={control} name="cover_path" render={({ field }) => <CoverUpload orgId={orgId} value={field.value ?? null} onChange={field.onChange} />} />
        </div>
      </Section>

      <Section id="s-description" title={t("sections.description")}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Controller
            control={control}
            name="content_locale"
            render={({ field }) => (
              <div className="flex items-center gap-2 text-sm">
                <Languages className="size-4 text-muted-foreground" />
                <Label htmlFor="f-content_locale" className="font-normal text-muted-foreground">{t("fields.writtenIn")}</Label>
                <Select value={field.value} onValueChange={field.onChange}>
                  <SelectTrigger id="f-content_locale" size="sm" className="w-32"><SelectValue /></SelectTrigger>
                  <SelectContent><SelectItem value="en">English</SelectItem><SelectItem value="fr">Français</SelectItem></SelectContent>
                </Select>
              </div>
            )}
          />
          {aiEnabled ? (
            <Button type="button" variant="outline" size="sm" onClick={onImprove} disabled={aiBusy !== null}>
              {aiBusy === "improve" ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />} {t("ai.improve")}
            </Button>
          ) : null}
        </div>
        <Controller
          control={control}
          name="description_html"
          render={({ field }) => (
            <RichTextEditor key={`d-${descKey}`} id="f-description_html" ariaLabel={t("fields.description")} value={field.value ?? ""} onChange={field.onChange} placeholder={t("placeholders.description")} />
          )}
        />
        {showTranslation ? (
          <div className="space-y-4 rounded-xl border border-dashed p-4">
            <div className="flex items-center justify-between">
              <span className="text-sm font-medium">{t("translation.title", { language: otherLocale === "fr" ? "Français" : "English" })}</span>
              <div className="flex gap-1">
                {aiEnabled ? (
                  <Button type="button" variant="ghost" size="sm" onClick={onTranslate} disabled={aiBusy !== null}>
                    {aiBusy === "translate" ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />} {t("ai.retranslate")}
                  </Button>
                ) : null}
                <Button type="button" variant="ghost" size="sm" onClick={() => { form.setValue("translation_title", ""); form.setValue("translation_description_html", ""); setShowTranslation(false); }}>
                  {t("translation.remove")}
                </Button>
              </div>
            </div>
            <Field label={t("fields.title")} htmlFor="f-translation_title">
              <Input id="f-translation_title" {...register("translation_title")} lang={otherLocale} />
            </Field>
            <Controller
              control={control}
              name="translation_description_html"
              render={({ field }) => (
                <RichTextEditor key={`t-${descKey}`} ariaLabel={t("translation.description")} value={field.value ?? ""} onChange={field.onChange} />
              )}
            />
          </div>
        ) : (
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => setShowTranslation(true)}>
              <Globe className="size-4" /> {t("translation.add", { language: otherLocale === "fr" ? "Français" : "English" })}
            </Button>
            {aiEnabled ? (
              <Button type="button" variant="outline" size="sm" onClick={onTranslate} disabled={aiBusy !== null}>
                {aiBusy === "translate" ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />} {t("ai.translate", { language: otherLocale === "fr" ? "Français" : "English" })}
              </Button>
            ) : null}
          </div>
        )}
      </Section>

      <Section id="s-when" title={t("sections.when")} description={hasRegistrants ? t("help.notifyOnChange") : undefined}>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label={t("fields.starts")} htmlFor="f-starts_at_local" error={err(errors.starts_at_local?.message)}>
            <Input id="f-starts_at_local" type="datetime-local" {...register("starts_at_local")} aria-invalid={Boolean(errors.starts_at_local)} />
          </Field>
          <Field label={t("fields.ends")} htmlFor="f-ends_at_local" error={err(errors.ends_at_local?.message)}>
            <Input id="f-ends_at_local" type="datetime-local" {...register("ends_at_local")} aria-invalid={Boolean(errors.ends_at_local)} />
          </Field>
        </div>
        <Field label={t("fields.timezone")} htmlFor="f-timezone" help={t("help.timezone")}>
          <Controller
            control={control}
            name="timezone"
            render={({ field }) => (
              <Select value={field.value} onValueChange={field.onChange}>
                <SelectTrigger id="f-timezone" className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent className="max-h-72">{timeZones.map((tz) => <SelectItem key={tz} value={tz}>{tz.replace(/_/g, " ")}</SelectItem>)}</SelectContent>
              </Select>
            )}
          />
        </Field>
      </Section>

      <Section id="s-where" title={t("sections.where")}>
        <Controller
          control={control}
          name="location_type"
          render={({ field }) => (
            <RadioGroup value={field.value} onValueChange={field.onChange} className="grid gap-2 sm:grid-cols-3">
              {([["in_person", MapPin], ["online", Video], ["hybrid", MonitorSmartphone]] as const).map(([v, Icon]) => (
                <Label key={v} htmlFor={`loc-${v}`} className="flex cursor-pointer items-center gap-2.5 rounded-xl border p-3 font-normal has-[[data-state=checked]]:border-primary has-[[data-state=checked]]:bg-primary/5">
                  <RadioGroupItem id={`loc-${v}`} value={v} />
                  <Icon className="size-4 text-muted-foreground" /> {t(`location.${v}`)}
                </Label>
              ))}
            </RadioGroup>
          )}
        />
        {locationType !== "online" ? (
          <div className="grid gap-5 sm:grid-cols-2">
            <Field label={t("fields.venue")} htmlFor="f-venue" error={err(errors.venue?.message)}>
              <Input id="f-venue" {...register("venue")} placeholder={t("placeholders.venue")} aria-invalid={Boolean(errors.venue)} />
            </Field>
            <Field label={t("fields.address")} htmlFor="f-address" help={t("help.address")}>
              <Input id="f-address" {...register("address")} />
            </Field>
          </div>
        ) : null}
        {locationType !== "in_person" ? (
          <Field label={t("fields.onlineUrl")} htmlFor="f-online_url" error={err(errors.online_url?.message)} help={t("help.onlineUrl")}>
            <Input id="f-online_url" type="url" {...register("online_url")} placeholder="https://meet.google.com/…" aria-invalid={Boolean(errors.online_url)} />
          </Field>
        ) : null}
      </Section>

      <Section id="s-registration" title={t("sections.registration")}>
        <Controller
          control={control}
          name="registration_mode"
          render={({ field }) => (
            <RadioGroup value={field.value} onValueChange={field.onChange} className="gap-2">
              {(["members_only", "email_verified", "open"] as const).map((m) => (
                <Label key={m} htmlFor={`mode-${m}`} className="flex cursor-pointer items-start gap-3 rounded-xl border p-3.5 font-normal has-[[data-state=checked]]:border-primary has-[[data-state=checked]]:bg-primary/5">
                  <RadioGroupItem id={`mode-${m}`} value={m} className="mt-0.5" />
                  <span>
                    <span className="block font-medium">{t(`modes.${m}.title`)}</span>
                    <span className="block text-sm text-muted-foreground">{t(`modes.${m}.body`)}</span>
                  </span>
                </Label>
              ))}
            </RadioGroup>
          )}
        />
        {regMode === "members_only" ? <p className="text-xs text-muted-foreground">{t("help.domains")}</p> : null}

        <div className="grid gap-5 sm:grid-cols-2">
          <Field label={t("fields.capacity")} htmlFor="f-capacity" error={err(errors.capacity?.message)} help={capacity === null ? t("help.unlimited") : undefined}>
            <Controller
              control={control}
              name="capacity"
              render={({ field }) => (
                <Input
                  id="f-capacity"
                  type="number"
                  inputMode="numeric"
                  min={1}
                  placeholder={t("placeholders.unlimited")}
                  value={field.value ?? ""}
                  onChange={(e) => field.onChange(e.target.value === "" ? null : Math.max(1, Math.floor(Number(e.target.value))))}
                />
              )}
            />
          </Field>
          <div className="flex items-start justify-between gap-4 rounded-xl border p-3.5">
            <div>
              <Label htmlFor="f-waitlist_enabled">{t("fields.waitlist")}</Label>
              <p className="mt-1 text-xs text-muted-foreground">{t("help.waitlist")}</p>
            </div>
            <Controller control={control} name="waitlist_enabled" render={({ field }) => <Switch id="f-waitlist_enabled" checked={field.value} onCheckedChange={field.onChange} disabled={capacity === null} />} />
          </div>
        </div>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label={t("fields.opens")} htmlFor="f-registration_opens_local" error={err(errors.registration_opens_local?.message)} help={t("help.optional")}>
            <Input id="f-registration_opens_local" type="datetime-local" {...register("registration_opens_local")} />
          </Field>
          <Field label={t("fields.deadline")} htmlFor="f-registration_deadline_local" error={err(errors.registration_deadline_local?.message)} help={t("help.optional")}>
            <Input id="f-registration_deadline_local" type="datetime-local" {...register("registration_deadline_local")} />
          </Field>
        </div>
      </Section>

      <Section id="s-questions" title={t("sections.questions")} description={t("help.questions")}>
        {questions.fields.map((q, index) => {
          const type = watchedQuestions?.[index]?.type;
          const qErr = errors.questions?.[index];
          return (
            <fieldset key={q.key} className="space-y-3 rounded-xl border p-4">
              <legend className="sr-only">{t("questions.legend", { n: index + 1 })}</legend>
              <div className="flex items-start gap-2">
                <Field label={t("questions.label")} htmlFor={`q-${index}-label`} error={err(qErr?.label?.message)} className="flex-1">
                  <Input id={`q-${index}-label`} {...register(`questions.${index}.label`)} placeholder={t("questions.labelPlaceholder")} />
                </Field>
                <div className="flex shrink-0 gap-0.5 pt-6">
                  <Button type="button" variant="ghost" size="icon" aria-label={t("questions.up")} disabled={index === 0} onClick={() => questions.move(index, index - 1)}><ArrowUp className="size-4" /></Button>
                  <Button type="button" variant="ghost" size="icon" aria-label={t("questions.down")} disabled={index === questions.fields.length - 1} onClick={() => questions.move(index, index + 1)}><ArrowDown className="size-4" /></Button>
                  <Button type="button" variant="ghost" size="icon" aria-label={t("questions.delete")} onClick={() => questions.remove(index)}><Trash2 className="size-4" /></Button>
                </div>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <Controller
                  control={control}
                  name={`questions.${index}.type`}
                  render={({ field }) => (
                    <Select value={field.value} onValueChange={field.onChange}>
                      <SelectTrigger aria-label={t("questions.type")} className="w-full"><SelectValue /></SelectTrigger>
                      <SelectContent>{QUESTION_TYPES.map((qt) => <SelectItem key={qt} value={qt}>{t(`questions.types.${qt}`)}</SelectItem>)}</SelectContent>
                    </Select>
                  )}
                />
                <Controller
                  control={control}
                  name={`questions.${index}.required`}
                  render={({ field }) => (
                    <label className="flex items-center gap-2 text-sm">
                      <Switch checked={field.value ?? false} onCheckedChange={field.onChange} /> {t("questions.required")}
                    </label>
                  )}
                />
              </div>
              {type === "single_choice" || type === "multiple_choice" ? (
                <Field label={t("questions.options")} htmlFor={`q-${index}-options`} help={t("questions.optionsHelp")} error={qErr?.options ? t("errors.minOptions") : undefined}>
                  <Controller
                    control={control}
                    name={`questions.${index}.options`}
                    render={({ field }) => (
                      <Textarea id={`q-${index}-options`} rows={3} value={(field.value ?? []).join("\n")} onChange={(e) => field.onChange(e.target.value.split("\n"))} />
                    )}
                  />
                </Field>
              ) : null}
              <Input aria-label={t("questions.help")} placeholder={t("questions.help")} {...register(`questions.${index}.help_text`)} />
            </fieldset>
          );
        })}
        <Button
          type="button"
          variant="outline"
          disabled={questions.fields.length >= MAX_QUESTIONS}
          onClick={() => questions.append({ label: "", type: "short_text", options: [], required: false, help_text: "" })}
        >
          <Plus className="size-4" /> {t("questions.add")}
        </Button>
      </Section>

      <Section id="s-checkin" title={t("sections.checkin")}>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label={t("fields.checkinMethod")} htmlFor="f-checkin_method">
            <Controller
              control={control}
              name="checkin_method"
              render={({ field }) => (
                <Select value={field.value} onValueChange={field.onChange}>
                  <SelectTrigger id="f-checkin_method" className="w-full"><SelectValue /></SelectTrigger>
                  <SelectContent>{(["ticket", "venue", "both"] as const).map((m) => <SelectItem key={m} value={m}>{t(`checkin.${m}`)}</SelectItem>)}</SelectContent>
                </Select>
              )}
            />
          </Field>
          <Field label={t("fields.checkinOpens")} htmlFor="f-checkin_opens_minutes">
            <Controller
              control={control}
              name="checkin_opens_minutes"
              render={({ field }) => (
                <Input id="f-checkin_opens_minutes" type="number" min={0} max={1440} value={field.value} onChange={(e) => field.onChange(Math.min(1440, Math.max(0, Number(e.target.value) || 0)))} />
              )}
            />
          </Field>
        </div>
        <div className="flex items-start justify-between gap-4">
          <div>
            <Label htmlFor="f-allow_walk_ins">{t("fields.walkIns")}</Label>
            <p className="mt-1 text-xs text-muted-foreground">{t("help.walkIns")}</p>
          </div>
          <Controller control={control} name="allow_walk_ins" render={({ field }) => <Switch id="f-allow_walk_ins" checked={field.value} onCheckedChange={field.onChange} />} />
        </div>
      </Section>

      <Section id="s-contact" title={t("sections.contact")} description={t("help.contact")}>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label={t("fields.contactName")} htmlFor="f-contact_name"><Input id="f-contact_name" {...register("contact_name")} /></Field>
          <Field label={t("fields.contactEmail")} htmlFor="f-contact_email" error={err(errors.contact_email?.message)}>
            <Input id="f-contact_email" type="email" {...register("contact_email")} />
          </Field>
        </div>
      </Section>

      <div className="sticky bottom-0 z-30 -mx-4 border-t bg-background/90 backdrop-blur sm:mx-0 sm:rounded-2xl sm:border">
        <div className="flex items-center justify-end gap-2 px-4 py-3">
          <Button type="button" variant="ghost" onClick={() => router.back()} disabled={pending}>{t("cancel")}</Button>
          {mode === "create" ? (
            <>
              <Button type="submit" variant="outline" disabled={pending}>{t("saveDraft")}</Button>
              <Button type="button" onClick={() => submit(true)} disabled={pending}>
                {pending ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
                {requiresApproval ? t("submitForApproval") : t("publish")}
              </Button>
            </>
          ) : (
            <Button type="submit" disabled={pending}>
              {pending ? <Loader2 className="size-4 animate-spin" /> : null} {t("save")}
            </Button>
          )}
        </div>
      </div>
    </form>
  );
}
