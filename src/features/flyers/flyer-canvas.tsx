"use client";

/* eslint-disable @next/next/no-img-element -- plain <img> so html-to-image can inline them */
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode, type Ref } from "react";
import { FONT_STACKS } from "./fonts";
import { FORMATS, onColor, readable, type FlyerContent, type FlyerFacts, type FormatId, type TemplateId } from "./model";

/**
 * The flyer itself, drawn at its real pixel size (e.g. 1080×1080). The editor
 * scales it down for preview with a CSS transform on a parent; the PNG export
 * captures this element as-is. Everything is real text, so it stays sharp.
 */

export type CanvasProps = {
  template: TemplateId;
  format: FormatId;
  content: FlyerContent;
  facts: FlyerFacts;
  artSrc: string | null;
  scanLabel: string;
  ref?: Ref<HTMLDivElement>;
};

type Ctx = {
  W: number;
  H: number;
  u: number; // 1% of the width, in px
  t: number; // text scale (shrinks to fit long text)
  ts: number; // u × t, for font sizes
  tall: boolean;
  c: FlyerContent;
  f: (typeof FONT_STACKS)[keyof typeof FONT_STACKS];
  facts: FlyerFacts;
  image: string | null;
  scanLabel: string;
};

const rgba = (hex: string, a: number) => {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
};

function headlineSize(x: Ctx, scale = 1) {
  const len = x.c.headline.length;
  const base = x.tall ? 11 : 8.2;
  const fit = len <= 16 ? 1.2 : len <= 28 ? 1 : len <= 44 ? 0.8 : 0.64;
  return base * fit * scale * (x.f.displayUpper ? 1.22 : 1) * x.ts;
}

function displayStyle(x: Ctx, size: number): CSSProperties {
  return {
    fontFamily: x.f.display,
    fontSize: size,
    fontWeight: x.f.displayUpper ? 400 : 800,
    lineHeight: x.f.displayUpper ? 0.95 : 1.04,
    letterSpacing: x.f.displayUpper ? "0.01em" : "-0.02em",
    textTransform: x.f.displayUpper ? "uppercase" : undefined,
    margin: 0,
    overflowWrap: "break-word",
  };
}

function Brand({ x, color, center }: { x: Ctx; color: string; center?: boolean }) {
  if (!x.c.showLogo) return <div />;
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 1.6 * x.u, justifyContent: center ? "center" : undefined, color }}>
      {x.facts.logoSrc ? (
        <img src={x.facts.logoSrc} alt="" style={{ height: 6 * x.u, width: 6 * x.u, objectFit: "contain", borderRadius: 1.2 * x.u, background: "#fff", padding: 0.5 * x.u }} />
      ) : null}
      <div style={{ fontFamily: x.f.body, fontSize: 2.3 * x.u, fontWeight: 700, lineHeight: 1.15 }}>
        {x.facts.orgName}
        {x.facts.group ? <div style={{ fontWeight: 500, opacity: 0.8, fontSize: 2 * x.u }}>{x.facts.group}</div> : null}
      </div>
    </div>
  );
}

function Qr({ x, size, caption, captionColor }: { x: Ctx; size: number; caption?: boolean; captionColor?: string }) {
  if (!x.c.showQr) return null;
  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 1 * x.u, flexShrink: 0 }}>
      <div
        style={{ width: size, height: size, background: "#fff", borderRadius: 1.4 * x.u, padding: 1 * x.u, boxSizing: "border-box", lineHeight: 0 }}
        // trusted: SVG produced by our own qrcode call on the server
        dangerouslySetInnerHTML={{ __html: x.facts.qrSvg.replace("<svg", '<svg width="100%" height="100%"') }}
      />
      {caption !== false ? (
        <div style={{ fontFamily: x.f.body, fontSize: 1.8 * x.u, fontWeight: 700, color: captionColor, textAlign: "center", maxWidth: size * 1.3, lineHeight: 1.2 }}>
          {x.c.cta || x.scanLabel}
        </div>
      ) : null}
    </div>
  );
}

function Details({ x, color, size = 1, align }: { x: Ctx; color: string; size?: number; align?: "center" }) {
  return (
    <div style={{ fontFamily: x.f.body, color, textAlign: align, display: "flex", flexDirection: "column", gap: 0.6 * x.u }}>
      <div style={{ fontSize: 3.4 * size * x.ts, fontWeight: 800, lineHeight: 1.1 }}>{x.facts.dateLine}</div>
      <div style={{ fontSize: 2.5 * size * x.ts, fontWeight: 600, opacity: 0.9 }}>{x.facts.timeLine}</div>
      {x.facts.place ? <div style={{ fontSize: 2.5 * size * x.ts, fontWeight: 500, opacity: 0.9 }}>{x.facts.place}</div> : null}
    </div>
  );
}

function Highlights({ x, color, bullet, size = 1, max }: { x: Ctx; color: string; bullet: ReactNode; size?: number; max?: number }) {
  const items = x.c.highlights.filter(Boolean).slice(0, max ?? (x.tall ? 4 : 3));
  if (!items.length) return null;
  return (
    <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 1.2 * x.u, fontFamily: x.f.body, color }}>
      {items.map((h, i) => (
        <li key={i} style={{ display: "flex", alignItems: "center", gap: 1.8 * x.u, fontSize: 2.9 * size * x.ts, fontWeight: 600, lineHeight: 1.2 }}>
          {bullet}
          <span>{h}</span>
        </li>
      ))}
    </ul>
  );
}

function Cover({ src, style }: { src: string; style?: CSSProperties }) {
  return <img src={src} alt="" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover", ...style }} />;
}

// ---------------------------------------------------------------------------

function Bold({ x }: { x: Ctx }) {
  const p = x.c.palette;
  const fg = onColor(p.primary);
  const band = p.secondary;
  const bandFg = onColor(band);
  const pad = 7 * x.u;
  const imageBand = x.image && x.tall ? 0.34 * x.H : 0;
  return (
    <div data-fit style={{ position: "absolute", inset: 0, background: p.primary, color: fg, display: "flex", flexDirection: "column" }}>
      {x.image && !x.tall ? <Cover src={x.image} style={{ opacity: 0.18 }} /> : null}
      {imageBand ? (
        <div style={{ position: "relative", height: imageBand, flexShrink: 0 }}>
          <Cover src={x.image!} />
          <div style={{ position: "absolute", inset: 0, background: `linear-gradient(to bottom, transparent 55%, ${p.primary})` }} />
        </div>
      ) : null}
      <div style={{ position: "relative", flex: 1, display: "flex", flexDirection: "column", padding: `${imageBand ? 0 : pad}px ${pad}px ${pad}px`, gap: 3.2 * x.u }}>
        <Brand x={x} color={fg} />
        <div style={{ flex: 1, display: "flex", flexDirection: "column", justifyContent: "center", gap: 3 * x.u }}>
          <h1 style={displayStyle(x, headlineSize(x, 1.08))}>{x.c.headline}</h1>
          <div style={{ width: 16 * x.u, height: 1.4 * x.u, background: readable(p.accent, p.primary), borderRadius: x.u }} />
          {x.c.subheadline ? <p style={{ margin: 0, fontFamily: x.f.body, fontSize: 3.3 * x.ts, fontWeight: 500, lineHeight: 1.3, maxWidth: "92%" }}>{x.c.subheadline}</p> : null}
          <Highlights x={x} color={fg} bullet={<span style={{ width: 1.6 * x.u, height: 1.6 * x.u, background: readable(p.accent, p.primary), flexShrink: 0 }} />} />
        </div>
      </div>
      <div style={{ position: "relative", background: band, color: bandFg, padding: `${4.5 * x.u}px ${pad}px`, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 4 * x.u }}>
        <Details x={x} color={bandFg} size={x.tall ? 1.15 : 1} />
        <Qr x={x} size={(x.tall ? 22 : 17) * x.u} captionColor={bandFg} />
      </div>
    </div>
  );
}

function Minimal({ x }: { x: Ctx }) {
  const p = x.c.palette;
  const fg = readable(p.text, p.background);
  const accent = readable(p.primary, p.background);
  const pad = 9 * x.u;
  return (
    <div data-fit style={{ position: "absolute", inset: 0, background: p.background, color: fg, padding: pad, display: "flex", flexDirection: "column", gap: 4 * x.u }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", borderBottom: `${0.25 * x.u}px solid ${rgba(fg, 0.15)}`, paddingBottom: 3 * x.u }}>
        <Brand x={x} color={fg} />
        <div style={{ width: 3 * x.u, height: 3 * x.u, borderRadius: "50%", background: accent }} />
      </div>
      {x.image && x.tall ? (
        <div style={{ position: "relative", height: 0.27 * x.H, borderRadius: 2 * x.u, overflow: "hidden", flexShrink: 0 }}>
          <Cover src={x.image} />
        </div>
      ) : null}
      <div style={{ flex: 1, display: "flex", flexDirection: "column", justifyContent: "center", gap: 3 * x.u }}>
        <h1 style={{ ...displayStyle(x, headlineSize(x, 0.92)), fontWeight: x.f.displayUpper ? 400 : 700 }}>
          {x.c.headline}
          <span style={{ color: accent }}>.</span>
        </h1>
        {x.c.subheadline ? <p style={{ margin: 0, fontFamily: x.f.body, fontSize: 3 * x.ts, lineHeight: 1.4, opacity: 0.72, maxWidth: "88%" }}>{x.c.subheadline}</p> : null}
        <Highlights x={x} color={fg} size={0.88} bullet={<span style={{ color: accent, fontWeight: 800 }}>—</span>} />
      </div>
      <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", gap: 4 * x.u, borderTop: `${0.25 * x.u}px solid ${rgba(fg, 0.15)}`, paddingTop: 3.5 * x.u }}>
        <Details x={x} color={fg} size={0.95} />
        <Qr x={x} size={(x.tall ? 20 : 16) * x.u} captionColor={accent} />
      </div>
    </div>
  );
}

function Gradient({ x }: { x: Ctx }) {
  const p = x.c.palette;
  const fg = onColor(p.primary);
  const pad = 7 * x.u;
  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        color: fg,
        background: `radial-gradient(circle at 85% 12%, ${rgba(p.accent, 0.85)} 0, transparent ${38 * x.u}px), radial-gradient(circle at 8% 88%, ${rgba(p.secondary, 0.9)} 0, transparent ${55 * x.u}px), linear-gradient(140deg, ${p.primary}, ${p.secondary})`,
      }}
    >
      {x.image ? <Cover src={x.image} style={{ opacity: 0.28, mixBlendMode: "luminosity" }} /> : null}
      <div data-fit style={{ position: "absolute", inset: 0, padding: pad, display: "flex", flexDirection: "column", gap: 4 * x.u }}>
        <Brand x={x} color={fg} />
        <div style={{ flex: 1, display: "flex", flexDirection: "column", justifyContent: "center", gap: 3 * x.u }}>
          <h1 style={{ ...displayStyle(x, headlineSize(x, 1.05)), textShadow: `0 ${0.4 * x.u}px ${2 * x.u}px rgba(0,0,0,0.18)` }}>{x.c.headline}</h1>
          {x.c.subheadline ? <p style={{ margin: 0, fontFamily: x.f.body, fontSize: 3.2 * x.ts, fontWeight: 500, lineHeight: 1.35, maxWidth: "90%" }}>{x.c.subheadline}</p> : null}
          <Highlights x={x} color={fg} bullet={<span style={{ width: 1.4 * x.u, height: 1.4 * x.u, borderRadius: "50%", background: fg, flexShrink: 0 }} />} />
        </div>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 4 * x.u,
            padding: 3.6 * x.u,
            borderRadius: 3 * x.u,
            background: fg === "#FFFFFF" ? "rgba(255,255,255,0.14)" : "rgba(255,255,255,0.45)",
            border: `${0.2 * x.u}px solid ${fg === "#FFFFFF" ? "rgba(255,255,255,0.35)" : "rgba(0,0,0,0.12)"}`,
          }}
        >
          <Details x={x} color={fg} />
          <Qr x={x} size={(x.tall ? 21 : 16) * x.u} captionColor={fg} />
        </div>
      </div>
    </div>
  );
}

function Photo({ x }: { x: Ctx }) {
  const p = x.c.palette;
  const pad = 7 * x.u;
  const tag = readable(p.accent, "#000000");
  return (
    <div style={{ position: "absolute", inset: 0, color: "#fff", background: `linear-gradient(160deg, ${p.primary}, ${p.secondary})` }}>
      {x.image ? <Cover src={x.image} /> : null}
      <div style={{ position: "absolute", inset: 0, background: "linear-gradient(to bottom, rgba(0,0,0,0.35) 0%, rgba(0,0,0,0.1) 30%, rgba(0,0,0,0.55) 62%, rgba(0,0,0,0.88) 100%)" }} />
      <div data-fit style={{ position: "absolute", inset: 0, padding: pad, display: "flex", flexDirection: "column", gap: 3 * x.u }}>
        <Brand x={x} color="#fff" />
        <div style={{ flex: 1 }} />
        {x.c.mood || x.facts.group ? (
          <div style={{ alignSelf: "flex-start", background: tag, color: onColor(tag), fontFamily: x.f.body, fontWeight: 800, fontSize: 2.2 * x.u, padding: `${0.8 * x.u}px ${2 * x.u}px`, borderRadius: 99 * x.u, textTransform: "uppercase", letterSpacing: "0.06em" }}>
            {x.facts.group ?? x.c.mood}
          </div>
        ) : null}
        <h1 style={displayStyle(x, headlineSize(x, 1.05))}>{x.c.headline}</h1>
        {x.c.subheadline ? <p style={{ margin: 0, fontFamily: x.f.body, fontSize: 3.1 * x.ts, lineHeight: 1.35, opacity: 0.92, maxWidth: "92%" }}>{x.c.subheadline}</p> : null}
        {x.tall ? <Highlights x={x} color="#fff" size={0.92} bullet={<span style={{ color: tag, fontWeight: 900 }}>✓</span>} /> : null}
        <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", gap: 4 * x.u, marginTop: 2 * x.u, paddingTop: 3 * x.u, borderTop: `${0.2 * x.u}px solid rgba(255,255,255,0.35)` }}>
          <Details x={x} color="#fff" />
          <Qr x={x} size={(x.tall ? 20 : 16) * x.u} captionColor="#fff" />
        </div>
      </div>
    </div>
  );
}

function Formal({ x }: { x: Ctx }) {
  const p = x.c.palette;
  const fg = readable(p.text, p.background);
  const ink = readable(p.primary, p.background);
  const gold = readable(p.accent, p.background);
  return (
    <div style={{ position: "absolute", inset: 0, background: p.background, color: fg }}>
      <div style={{ position: "absolute", inset: 2.6 * x.u, border: `${0.5 * x.u}px solid ${ink}` }} />
      <div style={{ position: "absolute", inset: 3.8 * x.u, border: `${0.15 * x.u}px solid ${gold}` }} />
      <div data-fit style={{ position: "absolute", inset: 3.8 * x.u, padding: `${6 * x.u}px ${7 * x.u}px`, display: "flex", flexDirection: "column", alignItems: "center", textAlign: "center", gap: 3 * x.u }}>
        <Brand x={x} color={ink} center />
        {x.image && x.tall ? (
          <div style={{ position: "relative", width: "62%", height: 0.2 * x.H, borderRadius: 2 * x.u, overflow: "hidden", flexShrink: 0, border: `${0.3 * x.u}px solid ${gold}` }}>
            <Cover src={x.image} />
          </div>
        ) : null}
        <div style={{ flex: 1, display: "flex", flexDirection: "column", justifyContent: "center", alignItems: "center", gap: 3 * x.u }}>
          <div style={{ display: "flex", alignItems: "center", gap: 2 * x.u, color: gold }}>
            <span style={{ width: 10 * x.u, height: 0.2 * x.u, background: gold }} />
            <span style={{ width: 1.4 * x.u, height: 1.4 * x.u, background: gold, transform: "rotate(45deg)" }} />
            <span style={{ width: 10 * x.u, height: 0.2 * x.u, background: gold }} />
          </div>
          <h1 style={{ ...displayStyle(x, headlineSize(x, 0.88)), color: ink, fontWeight: x.f.displayUpper ? 400 : 700, letterSpacing: x.f.displayUpper ? "0.04em" : "-0.01em" }}>{x.c.headline}</h1>
          {x.c.subheadline ? <p style={{ margin: 0, fontFamily: x.f.body, fontStyle: "italic", fontSize: 3 * x.ts, lineHeight: 1.4, maxWidth: "86%" }}>{x.c.subheadline}</p> : null}
          {x.c.highlights.length ? (
            <p style={{ margin: 0, fontFamily: x.f.body, fontSize: 2.4 * x.ts, letterSpacing: "0.04em", maxWidth: "90%", lineHeight: 1.5 }}>
              {x.c.highlights.slice(0, x.tall ? 4 : 3).join("  ·  ")}
            </p>
          ) : null}
        </div>
        <div style={{ fontFamily: x.f.body, color: fg }}>
          <div style={{ fontSize: 3 * x.ts, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.12em", color: ink }}>{x.facts.dateLine}</div>
          <div style={{ fontSize: 2.4 * x.ts, marginTop: 0.8 * x.u }}>{x.facts.timeLine}</div>
          {x.facts.place ? <div style={{ fontSize: 2.4 * x.ts, marginTop: 0.4 * x.u }}>{x.facts.place}</div> : null}
        </div>
        <Qr x={x} size={(x.tall ? 17 : 13) * x.u} captionColor={ink} />
      </div>
    </div>
  );
}

function Playful({ x }: { x: Ctx }) {
  const p = x.c.palette;
  const fg = readable(p.text, p.background);
  const pad = 7 * x.u;
  const sticker = p.accent;
  return (
    <div style={{ position: "absolute", inset: 0, background: p.background, color: fg, overflow: "hidden" }}>
      <div style={{ position: "absolute", width: (x.tall ? 72 : 56) * x.u, height: (x.tall ? 72 : 56) * x.u, borderRadius: "50%", background: p.primary, top: (x.tall ? -24 : -22) * x.u, right: (x.tall ? -22 : -20) * x.u }} />
      <div style={{ position: "absolute", width: 44 * x.u, height: 44 * x.u, borderRadius: "50%", background: rgba(p.accent, 0.9), bottom: -16 * x.u, left: -14 * x.u }} />
      <div style={{ position: "absolute", width: 22 * x.u, height: 22 * x.u, borderRadius: "50%", border: `${2.2 * x.u}px solid ${p.secondary}`, top: x.tall ? "40%" : "44%", right: -9 * x.u, opacity: 0.85 }} />
      {x.image ? (
        <div style={{ position: "absolute", width: (x.tall ? 40 : 26) * x.u, height: (x.tall ? 40 : 26) * x.u, borderRadius: "50%", overflow: "hidden", top: (x.tall ? 6 : 5) * x.u, right: (x.tall ? 6 : 5) * x.u, border: `${1 * x.u}px solid ${p.background}` }}>
          <Cover src={x.image} />
        </div>
      ) : null}
      <div data-fit style={{ position: "absolute", inset: 0, padding: pad, display: "flex", flexDirection: "column", gap: 3.4 * x.u }}>
        <Brand x={x} color={fg} />
        <div style={{ flex: 1, display: "flex", flexDirection: "column", justifyContent: "center", gap: 3.2 * x.u, paddingTop: x.image && x.tall ? 18 * x.u : 0 }}>
          <div style={{ alignSelf: "flex-start", transform: "rotate(-4deg)", background: sticker, color: onColor(sticker), fontFamily: x.f.display, fontWeight: x.f.displayUpper ? 400 : 800, fontSize: 3.4 * x.ts, padding: `${1.2 * x.u}px ${2.6 * x.u}px`, borderRadius: 2 * x.u, boxShadow: `${0.6 * x.u}px ${0.6 * x.u}px 0 ${fg}` }}>
            {x.facts.dateLine}
          </div>
          <h1 style={{ ...displayStyle(x, headlineSize(x, 1.02)), maxWidth: x.tall ? "94%" : "70%", textShadow: `${0.45 * x.u}px ${0.45 * x.u}px 0 ${rgba(p.primary, 0.55)}` }}>{x.c.headline}</h1>
          {x.c.subheadline ? <p style={{ margin: 0, fontFamily: x.f.body, fontSize: 3.1 * x.ts, fontWeight: 600, lineHeight: 1.35, maxWidth: "86%" }}>{x.c.subheadline}</p> : null}
          <div style={{ display: "flex", flexWrap: "wrap", gap: 1.4 * x.u, maxWidth: "92%" }}>
            {x.c.highlights.slice(0, x.tall ? 4 : 3).map((h, i) => (
              <span key={i} style={{ fontFamily: x.f.body, fontWeight: 700, fontSize: 2.4 * x.ts, padding: `${0.9 * x.u}px ${2.2 * x.u}px`, borderRadius: 99 * x.u, border: `${0.35 * x.u}px solid ${fg}`, background: p.background }}>
                {h}
              </span>
            ))}
          </div>
        </div>
        <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", gap: 4 * x.u }}>
          <div style={{ background: p.background, borderRadius: 2.4 * x.u, padding: `${2 * x.u}px ${2.6 * x.u}px`, border: `${0.35 * x.u}px solid ${fg}` }}>
            <div style={{ fontFamily: x.f.body, fontSize: 2.7 * x.ts, fontWeight: 800 }}>{x.facts.timeLine}</div>
            {x.facts.place ? <div style={{ fontFamily: x.f.body, fontSize: 2.4 * x.ts, fontWeight: 600, marginTop: 0.4 * x.u }}>{x.facts.place}</div> : null}
          </div>
          {x.c.showQr ? (
            <div style={{ transform: "rotate(3deg)", background: "#fff", borderRadius: 2.4 * x.u, padding: 1.6 * x.u, boxShadow: `${0.8 * x.u}px ${0.8 * x.u}px 0 ${fg}` }}>
              <Qr x={x} size={(x.tall ? 19 : 15) * x.u} captionColor="#0B0B0F" />
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}

const RENDERERS: Record<TemplateId, (props: { x: Ctx }) => ReactNode> = {
  bold: Bold,
  minimal: Minimal,
  gradient: Gradient,
  photo: Photo,
  formal: Formal,
  playful: Playful,
};

export function FlyerCanvas({ template, format, content: raw, facts, artSrc, scanLabel, ref }: CanvasProps) {
  const { width: W, height: H } = FORMATS[format];
  const tall = H / W > 1.3;
  const content = { ...raw, highlights: raw.highlights.map((h) => h.trim()).filter(Boolean) };
  const image = content.background === "cover" ? facts.coverSrc : content.background === "art" ? artSrc : null;

  // Shrink-to-fit: if long text overflows a [data-fit] column, step the text
  // size down (never the QR code) until everything fits. Tall formats start larger.
  const base = tall ? 1.15 : 1;
  const fitKey = JSON.stringify([template, format, content, facts.title, facts.dateLine, facts.timeLine, facts.place, Boolean(image)]);
  const [fit, setFit] = useState({ key: "", t: base });
  const [fontsLoaded, setFontsLoaded] = useState(0);
  const t = fit.key === fitKey ? fit.t : base;
  const innerRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let alive = true;
    document.fonts?.ready.then(() => alive && setFontsLoaded((n) => n + 1));
    return () => {
      alive = false;
    };
  }, [content.fontPair]);
  useLayoutEffect(() => {
    const root = innerRef.current;
    if (!root) return;
    const overflowing = [...root.querySelectorAll<HTMLElement>("[data-fit]")].some((el) => el.scrollHeight > el.clientHeight + 2);
    if (!overflowing || t <= 0.56) return;
    // measuring the DOM after render is what layout effects are for; converges in a few steps
    setFit({ key: fitKey, t: Math.round((t - 0.06) * 100) / 100 });
  }, [fitKey, t, fontsLoaded]);

  const x: Ctx = { W, H, u: W / 100, t, ts: (W / 100) * t, tall, c: content, f: FONT_STACKS[content.fontPair], facts, image, scanLabel };
  const Template = RENDERERS[template];
  return (
    <div ref={ref} style={{ position: "relative", width: W, height: H, overflow: "hidden", fontFamily: x.f.body, WebkitFontSmoothing: "antialiased" }}>
      <div ref={innerRef} style={{ position: "absolute", inset: 0 }}>
        <Template x={x} />
      </div>
    </div>
  );
}
