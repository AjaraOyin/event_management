import { z } from "zod";

/** Flyer building blocks shared by the editor (client) and the server. */

export const TEMPLATES = ["bold", "minimal", "gradient", "photo", "formal", "playful"] as const;
export type TemplateId = (typeof TEMPLATES)[number];

export const FORMATS = {
  square: { width: 1080, height: 1080 }, // Instagram post
  story: { width: 1080, height: 1920 }, // Instagram / WhatsApp story
  a4: { width: 1240, height: 1754 }, // A4 portrait at 150 dpi
} as const;
export type FormatId = keyof typeof FORMATS;
export const FORMAT_IDS = Object.keys(FORMATS) as FormatId[];

/** Display + body font pairs. Loaded with next/font in features/flyers/fonts.ts. */
export const FONT_PAIRS = ["modern", "elegant", "friendly", "classic", "impact", "tech"] as const;
export type FontPairId = (typeof FONT_PAIRS)[number];

export const BACKGROUNDS = ["none", "cover", "art"] as const;
export type BackgroundId = (typeof BACKGROUNDS)[number];

const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/);
const line = (max: number) => z.string().trim().max(max);

export const paletteSchema = z.object({
  primary: hex,
  secondary: hex,
  accent: hex,
  background: hex,
  text: hex,
});
export type Palette = z.infer<typeof paletteSchema>;

export const flyerContentSchema = z.object({
  headline: line(80),
  subheadline: line(160),
  highlights: z.array(line(80)).max(4),
  cta: line(40),
  palette: paletteSchema,
  fontPair: z.enum(FONT_PAIRS),
  mood: line(40),
  showQr: z.boolean(),
  showLogo: z.boolean(),
  background: z.enum(BACKGROUNDS),
  artSeed: z.number().int().min(0).max(1_000_000),
});
export type FlyerContent = z.infer<typeof flyerContentSchema>;

export const flyerSaveSchema = z.object({
  template: z.enum(TEMPLATES),
  format: z.enum(FORMAT_IDS as [FormatId, ...FormatId[]]),
  locale: z.enum(["en", "fr"]),
  content: flyerContentSchema,
});
export type FlyerSave = z.infer<typeof flyerSaveSchema>;

/** Event facts printed on the flyer, pre-formatted on the server for one locale. */
export type FlyerFacts = {
  title: string;
  orgName: string;
  group: string | null;
  dateLine: string;
  timeLine: string;
  place: string;
  shortUrl: string;
  qrSvg: string;
  logoSrc: string | null;
  coverSrc: string | null;
};

export function defaultContent(title: string, brand: string): FlyerContent {
  return {
    headline: title,
    subheadline: "",
    highlights: [],
    cta: "",
    palette: { primary: brand, secondary: "#0F172A", accent: "#F59E0B", background: "#FFFFFF", text: "#0F172A" },
    fontPair: "modern",
    mood: "",
    showQr: true,
    showLogo: true,
    background: "none",
    artSeed: 1,
  };
}

function luminance(hex: string) {
  const n = parseInt(hex.slice(1), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrast(a: string, b: string) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** Readable text colour (near-black/white) on top of a background colour. */
export function onColor(bg: string) {
  // 0.179 is where black and white text have equal WCAG contrast
  return luminance(bg) > 0.179 ? "#0B0B0F" : "#FFFFFF";
}

/** `fg` if it's readable on `bg` (large-text AA, 3:1), otherwise black or white. */
export function readable(fg: string, bg: string) {
  return contrast(fg, bg) >= 3 ? fg : onColor(bg);
}
