import { z } from "zod";
import { FONT_PAIRS, TEMPLATES } from "@/features/flyers/model";

/**
 * What we ask Gemini for (JSON Schema, sent as `responseJsonSchema`) and how we
 * validate what comes back (Zod). Validation is forgiving: over-long text is
 * trimmed and bad colours fall back, so one sloppy field never fails a request.
 */

const clip = (max: number) => z.string().transform((s) => s.trim().replace(/\s+/g, " ").slice(0, max));
const color = (fallback: string) =>
  z.string().transform((s) => (/^#[0-9a-fA-F]{6}$/.test(s.trim()) ? s.trim().toUpperCase() : fallback));

// ---- Flyer copy -----------------------------------------------------------

export const flyerCopySchema = z.object({
  headline: clip(80),
  subheadline: clip(160),
  highlights: z.array(clip(80)).transform((a) => a.filter(Boolean).slice(0, 4)),
  cta: clip(40),
  palette: z.object({
    primary: color("#4F46E5"),
    secondary: color("#0F172A"),
    accent: color("#F59E0B"),
    background: color("#FFFFFF"),
    text: color("#0F172A"),
  }),
  fontPair: z.string().transform((s) => ((FONT_PAIRS as readonly string[]).includes(s) ? (s as (typeof FONT_PAIRS)[number]) : "modern")),
  template: z.string().transform((s) => ((TEMPLATES as readonly string[]).includes(s) ? (s as (typeof TEMPLATES)[number]) : "bold")),
  mood: clip(40),
});
export type FlyerCopy = z.infer<typeof flyerCopySchema>;

const hexProp = { type: "string", description: "Hex colour like #1A2B3C" };

export const flyerCopyJsonSchema = {
  type: "object",
  properties: {
    headline: { type: "string", description: "Punchy headline, max 8 words" },
    subheadline: { type: "string", description: "One sentence, max 20 words" },
    highlights: { type: "array", items: { type: "string", description: "Max 8 words" }, minItems: 2, maxItems: 4 },
    cta: { type: "string", description: "Call to action, max 4 words" },
    palette: {
      type: "object",
      properties: { primary: hexProp, secondary: hexProp, accent: hexProp, background: hexProp, text: hexProp },
      required: ["primary", "secondary", "accent", "background", "text"],
    },
    fontPair: { type: "string", enum: [...FONT_PAIRS] },
    template: { type: "string", enum: [...TEMPLATES] },
    mood: { type: "string", description: "One or two words" },
  },
  required: ["headline", "subheadline", "highlights", "cta", "palette", "fontPair", "template", "mood"],
} as const;

// ---- Description helper -----------------------------------------------------

export const improvedDescriptionSchema = z.object({
  paragraphs: z.array(clip(1200)).transform((a) => a.filter(Boolean).slice(0, 6)),
  highlights: z.array(clip(160)).transform((a) => a.filter(Boolean).slice(0, 6)),
});
export const improvedDescriptionJsonSchema = {
  type: "object",
  properties: {
    paragraphs: { type: "array", items: { type: "string" }, minItems: 1, maxItems: 4 },
    highlights: { type: "array", items: { type: "string" }, maxItems: 6, description: "Optional bullet points; empty if not useful" },
  },
  required: ["paragraphs", "highlights"],
} as const;

// ---- Tags -------------------------------------------------------------------

export const suggestedTagsSchema = z.object({
  tags: z
    .array(z.string())
    .transform((a) => [...new Set(a.map((t) => t.trim().toLowerCase().replace(/^#/, "").slice(0, 30)).filter(Boolean))].slice(0, 6)),
});
export const suggestedTagsJsonSchema = {
  type: "object",
  properties: { tags: { type: "array", items: { type: "string" }, minItems: 3, maxItems: 6 } },
  required: ["tags"],
} as const;

// ---- Translation ------------------------------------------------------------

export const translationSchema = z.object({ title: clip(120), html: z.string().max(40_000) });
export const translationJsonSchema = {
  type: "object",
  properties: {
    title: { type: "string" },
    html: { type: "string", description: "Translated description, same HTML tags as the input" },
  },
  required: ["title", "html"],
} as const;
