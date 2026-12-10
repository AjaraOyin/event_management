"use server";

import { revalidatePath } from "next/cache";
import { getManagedEvent } from "@/features/events/access";
import { fail, ok, type ActionResult } from "@/lib/action-result";
import { AiError, generateJson } from "@/lib/ai/gemini";
import { flyerCopyPrompt } from "@/lib/ai/prompts";
import { flyerCopyJsonSchema, flyerCopySchema, type FlyerCopy } from "@/lib/ai/schemas";
import { logAudit } from "@/lib/audit";
import { htmlToText } from "@/lib/sanitize";
import { createClient } from "@/lib/supabase/server";
import type { Json } from "@/types/database";
import { localizedText, placeLine, whenLines } from "./facts";
import { flyerSaveSchema } from "./model";

const UUID = /^[0-9a-f-]{36}$/i;

/** Gemini writes the copy and picks a style; cached per event + language + variant. */
export async function generateFlyerCopy(eventId: string, locale: "en" | "fr", variant = 0): Promise<ActionResult<FlyerCopy>> {
  const managed = await getManagedEvent(eventId);
  if (!managed) return fail("forbidden");
  if (locale !== "en" && locale !== "fr") return fail("invalid");
  const { ctx, event } = managed;
  const text = localizedText(event, locale);
  const when = whenLines(event.starts_at, event.ends_at, event.timezone, locale);
  const brief = {
    title: text.title,
    description: htmlToText(text.html, 2500),
    category: event.category,
    tags: event.tags,
    group: event.group?.name ?? null,
    orgName: ctx.org.name,
    when: `${when.dateLine}, ${when.timeLine}`,
    place: placeLine(event, locale),
  };
  const v = Math.max(0, Math.min(Math.floor(variant) || 0, 50));
  try {
    const copy = await generateJson({
      kind: "flyer_copy",
      schema: flyerCopySchema,
      jsonSchema: flyerCopyJsonSchema,
      prompt: flyerCopyPrompt(brief, locale, Boolean(event.cover_path), v),
      cacheInput: { brief, locale, variant: v, hasCover: Boolean(event.cover_path) },
      orgId: ctx.org.id,
      eventId,
      userId: ctx.user.id,
    });
    return ok(copy);
  } catch (error) {
    if (error instanceof AiError) return fail(error.code);
    throw error;
  }
}

/** Creates or updates a saved flyer (the PNG is uploaded by the browser afterwards). */
export async function saveFlyer(eventId: string, flyerId: string | null, input: unknown): Promise<ActionResult<{ id: string }>> {
  const managed = await getManagedEvent(eventId);
  if (!managed) return fail("forbidden");
  const parsed = flyerSaveSchema.safeParse(input);
  if (!parsed.success) return fail("invalid");
  const v = parsed.data;
  const supabase = await createClient();
  const row = { template: v.template, format: v.format, locale: v.locale, content: v.content as unknown as NonNullable<Json>, created_by: managed.ctx.user.id };

  if (flyerId) {
    if (!UUID.test(flyerId)) return fail("invalid");
    const { created_by: _keep, ...update } = row;
    void _keep;
    const { data, error } = await supabase.from("flyers").update(update).eq("id", flyerId).eq("event_id", eventId).select("id").maybeSingle();
    if (error || !data) return fail(error ? "generic" : "notFound");
    revalidatePath(`/dashboard/events/${eventId}/flyer`);
    return ok({ id: data.id });
  }
  const { data, error } = await supabase.from("flyers").insert({ ...row, event_id: eventId }).select("id").single();
  if (error) return fail("generic");
  await logAudit({ orgId: managed.ctx.org.id, actorId: managed.ctx.user.id, action: "flyer.create", entityType: "event", entityId: eventId, metadata: { flyer_id: data.id, template: v.template, format: v.format } });
  revalidatePath(`/dashboard/events/${eventId}/flyer`);
  return ok({ id: data.id });
}

/** Records where the browser uploaded the exported files. */
export async function setFlyerFiles(eventId: string, flyerId: string, files: { image?: boolean; pdf?: boolean }): Promise<ActionResult> {
  const managed = await getManagedEvent(eventId);
  if (!managed) return fail("forbidden");
  if (!UUID.test(flyerId)) return fail("invalid");
  const update: { image_path?: string; pdf_path?: string } = {};
  if (files.image) update.image_path = `${eventId}/${flyerId}.png`;
  if (files.pdf) update.pdf_path = `${eventId}/${flyerId}.pdf`;
  if (!Object.keys(update).length) return ok(undefined);
  const supabase = await createClient();
  const { error } = await supabase.from("flyers").update(update).eq("id", flyerId).eq("event_id", eventId);
  if (error) return fail("generic");
  revalidatePath(`/dashboard/events/${eventId}/flyer`);
  return ok(undefined);
}

export async function deleteFlyer(eventId: string, flyerId: string): Promise<ActionResult> {
  const managed = await getManagedEvent(eventId);
  if (!managed) return fail("forbidden");
  if (!UUID.test(flyerId)) return fail("invalid");
  const supabase = await createClient();
  const { data, error } = await supabase.from("flyers").delete().eq("id", flyerId).eq("event_id", eventId).select("image_path, pdf_path").maybeSingle();
  if (error) return fail("generic");
  if (!data) return fail("notFound");
  const paths = [data.image_path, data.pdf_path].filter((p): p is string => !!p);
  if (paths.length) {
    const { error: rmError } = await supabase.storage.from("flyers").remove(paths);
    if (rmError) console.error("[flyers] could not remove files:", rmError.message);
  }
  revalidatePath(`/dashboard/events/${eventId}/flyer`);
  return ok(undefined);
}
