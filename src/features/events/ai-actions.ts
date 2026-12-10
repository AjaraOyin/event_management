"use server";

import { z } from "zod";
import { fail, ok, type ActionResult } from "@/lib/action-result";
import { AiError, generateJson } from "@/lib/ai/gemini";
import { improveDescriptionPrompt, suggestTagsPrompt, translatePrompt, type EventBrief } from "@/lib/ai/prompts";
import {
  improvedDescriptionJsonSchema,
  improvedDescriptionSchema,
  suggestedTagsJsonSchema,
  suggestedTagsSchema,
  translationJsonSchema,
  translationSchema,
} from "@/lib/ai/schemas";
import { getOrgContext } from "@/lib/org/context";
import { htmlToText, sanitizeDescription } from "@/lib/sanitize";

/**
 * "✨" helpers in the event form. They work on what's typed in the form (the
 * event may not exist yet), and only send event text to Gemini.
 */

const draftSchema = z.object({
  title: z.string().trim().max(200).default(""),
  descriptionHtml: z.string().max(40_000).default(""),
  category: z.string().trim().max(60).nullish(),
  tags: z.array(z.string().max(30)).max(20).default([]),
  locale: z.enum(["en", "fr"]),
});
type Draft = z.infer<typeof draftSchema>;


function brief(d: Draft, orgName: string): EventBrief {
  return { title: d.title, description: htmlToText(d.descriptionHtml, 4000), category: d.category ?? null, tags: d.tags, group: null, orgName, when: "(not shown)", place: "(not shown)" };
}

const escapeHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

function aiFail(error: unknown) {
  if (error instanceof AiError) return fail(error.code);
  throw error;
}

/** Rewrites the description; we build the HTML ourselves from plain paragraphs. */
export async function improveDescription(input: unknown): Promise<ActionResult<{ html: string }>> {
  const ctx = await getOrgContext();
  if (!ctx) return fail("forbidden");
  const parsed = draftSchema.safeParse(input);
  if (!parsed.success) return fail("invalid");
  const d = parsed.data;
  if (!d.title && !htmlToText(d.descriptionHtml)) return fail("invalid");
  const b = brief(d, ctx.org.name);
  try {
    const out = await generateJson({
      kind: "improve_description",
      schema: improvedDescriptionSchema,
      jsonSchema: improvedDescriptionJsonSchema,
      prompt: improveDescriptionPrompt(b, d.locale),
      cacheInput: { title: b.title, description: b.description, category: b.category, locale: d.locale },
      orgId: ctx.org.id,
      userId: ctx.user.id,
    });
    const html =
      out.paragraphs.map((p) => `<p>${escapeHtml(p)}</p>`).join("") +
      (out.highlights.length ? `<ul>${out.highlights.map((h) => `<li><p>${escapeHtml(h)}</p></li>`).join("")}</ul>` : "");
    return ok({ html: sanitizeDescription(html) });
  } catch (error) {
    return aiFail(error);
  }
}

export async function suggestTags(input: unknown): Promise<ActionResult<{ tags: string[] }>> {
  const ctx = await getOrgContext();
  if (!ctx) return fail("forbidden");
  const parsed = draftSchema.safeParse(input);
  if (!parsed.success) return fail("invalid");
  const d = parsed.data;
  if (!d.title) return fail("invalid");
  const b = brief(d, ctx.org.name);
  try {
    const out = await generateJson({
      kind: "suggest_tags",
      schema: suggestedTagsSchema,
      jsonSchema: suggestedTagsJsonSchema,
      prompt: suggestTagsPrompt(b, d.locale),
      cacheInput: { title: b.title, description: b.description, category: b.category, tags: d.tags, locale: d.locale },
      orgId: ctx.org.id,
      userId: ctx.user.id,
    });
    const existing = new Set(d.tags.map((t) => t.toLowerCase()));
    return ok({ tags: out.tags.filter((t) => !existing.has(t)) });
  } catch (error) {
    return aiFail(error);
  }
}

const translateSchema = z.object({
  title: z.string().trim().max(200),
  descriptionHtml: z.string().max(40_000).default(""),
  from: z.enum(["en", "fr"]),
  to: z.enum(["en", "fr"]),
});

/** Translates title + description, keeping the formatting; the result is re-sanitized. */
export async function translateContent(input: unknown): Promise<ActionResult<{ title: string; html: string }>> {
  const ctx = await getOrgContext();
  if (!ctx) return fail("forbidden");
  const parsed = translateSchema.safeParse(input);
  if (!parsed.success || parsed.data.from === parsed.data.to || !parsed.data.title) return fail("invalid");
  const d = parsed.data;
  const html = sanitizeDescription(d.descriptionHtml);
  try {
    const out = await generateJson({
      kind: "translate",
      schema: translationSchema,
      jsonSchema: translationJsonSchema,
      prompt: translatePrompt(d.title, html, d.from, d.to),
      cacheInput: { title: d.title, html, from: d.from, to: d.to },
      orgId: ctx.org.id,
      userId: ctx.user.id,
    });
    return ok({ title: out.title, html: sanitizeDescription(out.html) });
  } catch (error) {
    return aiFail(error);
  }
}
