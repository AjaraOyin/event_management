import { Bebas_Neue, DM_Sans, Fredoka, Inter, Lato, Merriweather, Nunito, Playfair_Display, Sora, Source_Sans_3, Space_Grotesk } from "next/font/google";
import type { FontPairId } from "./model";

/**
 * Flyer fonts, self-hosted by next/font (same origin, so the PNG export can
 * embed them). Only imported by the flyer editor, and not preloaded, so other
 * pages never download them.
 */
const spaceGrotesk = Space_Grotesk({ subsets: ["latin", "latin-ext"], preload: false, display: "block", variable: "--ff-space-grotesk" });
const inter = Inter({ subsets: ["latin", "latin-ext"], preload: false, display: "block", variable: "--ff-inter" });
const playfair = Playfair_Display({ subsets: ["latin", "latin-ext"], preload: false, display: "block", variable: "--ff-playfair" });
const sourceSans = Source_Sans_3({ subsets: ["latin", "latin-ext"], preload: false, display: "block", variable: "--ff-source-sans" });
const fredoka = Fredoka({ subsets: ["latin", "latin-ext"], preload: false, display: "block", variable: "--ff-fredoka" });
const nunito = Nunito({ subsets: ["latin", "latin-ext"], preload: false, display: "block", variable: "--ff-nunito" });
const merriweather = Merriweather({ subsets: ["latin", "latin-ext"], preload: false, display: "block", weight: ["400", "700", "900"], variable: "--ff-merriweather" });
const lato = Lato({ subsets: ["latin", "latin-ext"], preload: false, display: "block", weight: ["400", "700", "900"], variable: "--ff-lato" });
const bebas = Bebas_Neue({ subsets: ["latin", "latin-ext"], preload: false, display: "block", weight: "400", variable: "--ff-bebas" });
const sora = Sora({ subsets: ["latin", "latin-ext"], preload: false, display: "block", variable: "--ff-sora" });
const dmSans = DM_Sans({ subsets: ["latin", "latin-ext"], preload: false, display: "block", variable: "--ff-dm-sans" });

/** Put this on a wrapper so the CSS variables below resolve inside it. */
export const flyerFontVariables = [spaceGrotesk, inter, playfair, sourceSans, fredoka, nunito, merriweather, lato, bebas, sora, dmSans]
  .map((f) => f.variable)
  .join(" ");

export const FONT_STACKS: Record<FontPairId, { display: string; body: string; displayUpper?: boolean; label: string }> = {
  modern: { display: "var(--ff-space-grotesk), sans-serif", body: "var(--ff-inter), sans-serif", label: "Space Grotesk + Inter" },
  elegant: { display: "var(--ff-playfair), serif", body: "var(--ff-source-sans), sans-serif", label: "Playfair Display + Source Sans" },
  friendly: { display: "var(--ff-fredoka), sans-serif", body: "var(--ff-nunito), sans-serif", label: "Fredoka + Nunito" },
  classic: { display: "var(--ff-merriweather), serif", body: "var(--ff-lato), sans-serif", label: "Merriweather + Lato" },
  impact: { display: "var(--ff-bebas), sans-serif", body: "var(--ff-inter), sans-serif", displayUpper: true, label: "Bebas Neue + Inter" },
  tech: { display: "var(--ff-sora), sans-serif", body: "var(--ff-dm-sans), sans-serif", label: "Sora + DM Sans" },
};
