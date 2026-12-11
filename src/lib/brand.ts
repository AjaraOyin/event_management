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

const toHex = (n: number) => Math.round(Math.min(255, Math.max(0, n))).toString(16).padStart(2, "0");

/** Mixes two colors in sRGB; t = 0 gives `a`, t = 1 gives `b`. */
export function mixHex(a: string, b: string, t: number) {
  const x = hexToRgb(a), y = hexToRgb(b);
  if (!x || !y) return a;
  return `#${toHex(x.r + (y.r - x.r) * t)}${toHex(x.g + (y.g - x.g) * t)}${toHex(x.b + (y.b - x.b) * t)}`;
}

/**
 * The org's color, nudged toward black (light theme) or white (dark theme)
 * just enough to reach the WCAG AA text contrast of 4.5:1 on `background`.
 * Colors that already pass are returned unchanged.
 */
export function accessibleOn(hex: string, background: string, min = 4.5) {
  const target = luminance(background) > 0.18 ? "#000000" : "#ffffff";
  for (let step = 0; step <= 20; step++) {
    const c = mixHex(hex, target, step / 20);
    if (contrastRatio(c, background) >= min) return c;
  }
  return target;
}

/**
 * Reference backgrounds the brand color must stay readable on: the lightest
 * tinted surface of the light theme, and the lightest surface (cards,
 * sidebar) of the dark theme.
 */
export const LIGHT_SURFACE = "#f5f5f5";
export const DARK_SURFACE = "#262626";

/**
 * Attributes that re-theme a subtree with the org's color: spread them on the
 * wrapper element ({...brandAttrs(org.primary_color)}). Two shades are
 * computed, and globals.css picks one per theme from [data-brand].
 */
export function brandAttrs(hex: string | null | undefined): { style?: CSSProperties; "data-brand"?: "" } {
  if (!hex || !hexToRgb(hex)) return {};
  const light = accessibleOn(hex, LIGHT_SURFACE);
  const dark = accessibleOn(hex, DARK_SURFACE);
  return {
    "data-brand": "",
    style: {
      "--brand-light": light,
      "--brand-light-fg": readableTextOn(light),
      "--brand-dark": dark,
      "--brand-dark-fg": readableTextOn(dark),
    } as CSSProperties,
  };
}
