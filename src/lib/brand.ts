import type { CSSProperties } from "react";

/**
 * Org branding: turns the org's primary color into CSS variables so every
 * shadcn component (buttons, focus rings, badges) picks it up.
 */

export function hexToRgb(hex: string) {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex.trim());
  if (!m) return null;
  return { r: parseInt(m[1], 16), g: parseInt(m[2], 16), b: parseInt(m[3], 16) };
}

/** WCAG relative luminance (0 = black, 1 = white). */
export function luminance(hex: string) {
  const rgb = hexToRgb(hex);
  if (!rgb) return 0;
  const lin = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(rgb.r) + 0.7152 * lin(rgb.g) + 0.0722 * lin(rgb.b);
}

export function contrastRatio(a: string, b: string) {
  const [l1, l2] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (l1 + 0.05) / (l2 + 0.05);
}

/** Black or white, whichever reads better on the given background. */
export function readableTextOn(hex: string) {
  return contrastRatio(hex, "#ffffff") >= contrastRatio(hex, "#000000") ? "#ffffff" : "#0a0a0a";
}

/** Inline style that re-themes a subtree with the org's color. */
export function brandStyle(hex: string | null | undefined): CSSProperties | undefined {
  if (!hex || !hexToRgb(hex)) return undefined;
  const fg = readableTextOn(hex);
  return {
    "--primary": hex,
    "--primary-foreground": fg,
    "--ring": `${hex}99`,
    "--sidebar-primary": hex,
    "--sidebar-primary-foreground": fg,
  } as CSSProperties;
}
