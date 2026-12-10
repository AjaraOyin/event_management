"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Download, FileDown, Image as ImageIcon, Loader2, RefreshCw, Save, Sparkles, TriangleAlert } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { generateFlyerCopy, saveFlyer, setFlyerFiles } from "@/features/flyers/actions";
import { FlyerCanvas } from "@/features/flyers/flyer-canvas";
import { FONT_STACKS } from "@/features/flyers/fonts";
import {
  BACKGROUNDS,
  FONT_PAIRS,
  FORMAT_IDS,
  FORMATS,
  TEMPLATES,
  type FlyerContent,
  type FlyerFacts,
  type FlyerSave,
  type FormatId,
  type Palette,
  type TemplateId,
} from "@/features/flyers/model";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";

type Locale = "en" | "fr";
const PALETTE_KEYS: (keyof Palette)[] = ["primary", "secondary", "accent", "background", "text"];

function artUrl(eventId: string, c: FlyerContent) {
  const q = new URLSearchParams({
    kind: "art",
    mood: c.mood || "vibrant",
    c1: c.palette.primary.slice(1),
    c2: c.palette.secondary.slice(1),
    c3: c.palette.accent.slice(1),
    seed: String(c.artSeed),
    w: "1080",
    h: "1920",
  });
  return `/dashboard/events/${eventId}/flyer/asset?${q}`;
}

const pad4 = (a: string[]) => [...a, "", "", "", ""].slice(0, 4);

export function FlyerEditor({
  eventId,
  flyerId: initialId,
  initial,
  facts,
  slug,
  aiEnabled,
  isPublic,
}: {
  eventId: string;
  flyerId: string | null;
  initial: FlyerSave;
  facts: Record<Locale, FlyerFacts>;
  slug: string;
  aiEnabled: boolean;
  isPublic: boolean;
}) {
  const t = useTranslations("flyer");
  const te = useTranslations("errors");
  const router = useRouter();
  const [flyerId, setFlyerId] = useState(initialId);
  const [template, setTemplate] = useState<TemplateId>(initial.template);
  const [format, setFormat] = useState<FormatId>(initial.format);
  const [locale, setLocale] = useState<Locale>(initial.locale);
  const [content, setContent] = useState<FlyerContent>({ ...initial.content, highlights: pad4(initial.content.highlights) });
  const [variant, setVariant] = useState(0);
  const [generatedOnce, setGeneratedOnce] = useState(Boolean(initialId));
  const [generating, startGenerating] = useTransition();
  const [busy, setBusy] = useState<null | "save" | "png" | "pdf">(null);

  // Background art is fetched only on explicit actions, not on every palette tweak
  const [artRequest, setArtRequest] = useState<string | null>(initial.content.background === "art" ? artUrl(eventId, initial.content) : null);
  const [artReady, setArtReady] = useState<string | null>(null);
  const [artLoading, setArtLoading] = useState(false);

  useEffect(() => {
    if (!artRequest) return;
    let cancelled = false;
    const img = new window.Image();
    img.onload = () => {
      if (cancelled) return;
      setArtReady(artRequest);
      setArtLoading(false);
    };
    img.onerror = () => {
      if (cancelled) return;
      setArtLoading(false);
      toast.error(t("artFailed"));
    };
    img.src = artRequest;
    return () => {
      cancelled = true;
    };
  }, [artRequest, t]);

  const requestArt = (c: FlyerContent) => {
    const url = artUrl(eventId, c);
    if (url === artReady) return;
    setArtLoading(true);
    setArtRequest(url);
  };

  const set = <K extends keyof FlyerContent>(key: K, value: FlyerContent[K]) => setContent((c) => ({ ...c, [key]: value }));
  const setPalette = (key: keyof Palette, value: string) => setContent((c) => ({ ...c, palette: { ...c.palette, [key]: value.toUpperCase() } }));

  // ---- preview scaling -------------------------------------------------------
  const { width: W, height: H } = FORMATS[format];
  const boxRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ width: 0, viewHeight: 900 });
  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => setBox({ width: entry.contentRect.width, viewHeight: window.innerHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  // keep tall formats within the viewport height on desktop
  const scale = box.width ? Math.min(box.width / W, Math.max(420, box.viewHeight - 160) / H) : 0;

  // ---- AI --------------------------------------------------------------------
  const generate = (nextVariant: number) =>
    startGenerating(async () => {
      const res = await generateFlyerCopy(eventId, locale, nextVariant);
      if (!res.ok) {
        toast.error(te(res.error));
        return;
      }
      const copy = res.data;
      setVariant(nextVariant);
      setContent((c) => ({
        ...c,
        headline: copy.headline,
        subheadline: copy.subheadline,
        highlights: pad4(copy.highlights),
        cta: copy.cta,
        palette: copy.palette,
        fontPair: copy.fontPair,
        mood: copy.mood,
      }));
      // the AI's template pick is a starting point; later regenerations keep the user's choice
      if (!generatedOnce) {
        setTemplate(copy.template === "photo" && !facts[locale].coverSrc ? "gradient" : copy.template);
        setGeneratedOnce(true);
      }
      toast.success(t("generated"));
    });

  // ---- export ----------------------------------------------------------------
  const warmedUp = useRef(false);
  async function capture(kind: "png" | "jpeg") {
    const node = canvasRef.current;
    if (!node) throw new Error("no canvas");
    const { toPng, toJpeg } = await import("html-to-image");
    await document.fonts.ready;
    await Promise.all(
      [...node.querySelectorAll("img")].map((img) => (img.complete ? null : new Promise((r) => { img.onload = img.onerror = r; }))),
    );
    // includeQueryParams: our image URLs differ only by query (?kind=cover vs ?kind=logo)
    const opts = { width: W, height: H, pixelRatio: 1, cacheBust: false, includeQueryParams: true, backgroundColor: "#ffffff" };
    // the first capture sometimes misses fonts/images (notably Safari); a throwaway pass fixes it
    if (!warmedUp.current) {
      await toPng(node, opts).catch(() => null);
      warmedUp.current = true;
    }
    return kind === "png" ? toPng(node, opts) : toJpeg(node, { ...opts, quality: 0.92 });
  }

  async function pdfBlob() {
    const { jsPDF } = await import("jspdf");
    const jpeg = await capture("jpeg");
    const doc =
      format === "a4"
        ? new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" })
        : new jsPDF({ orientation: "portrait", unit: "px", format: [W, H], hotfixes: ["px_scaling"] });
    const [pw, ph] = format === "a4" ? [210, 297] : [W, H];
    doc.addImage(jpeg, "JPEG", 0, 0, pw, ph);
    return doc.output("blob");
  }

  const fileBase = `${slug}-flyer-${format}`;
  function download(href: string, name: string) {
    const a = document.createElement("a");
    a.href = href;
    a.download = name;
    a.click();
  }

  async function exportPng() {
    setBusy("png");
    try {
      download(await capture("png"), `${fileBase}.png`);
    } catch (e) {
      console.error(e);
      toast.error(t("exportFailed"));
    } finally {
      setBusy(null);
    }
  }

  async function exportPdf() {
    setBusy("pdf");
    try {
      const url = URL.createObjectURL(await pdfBlob());
      download(url, `${fileBase}.pdf`);
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch (e) {
      console.error(e);
      toast.error(t("exportFailed"));
    } finally {
      setBusy(null);
    }
  }

  async function save() {
    setBusy("save");
    try {
      const payload: FlyerSave = { template, format, locale, content: { ...content, highlights: content.highlights.map((h) => h.trim()).filter(Boolean) } };
      const res = await saveFlyer(eventId, flyerId, payload);
      if (!res.ok) {
        toast.error(te(res.error));
        return;
      }
      const id = res.data.id;
      setFlyerId(id);
      // the image upload is best-effort: the design itself is already saved
      try {
        const png = await (await fetch(await capture("png"))).blob();
        const { error } = await createClient().storage.from("flyers").upload(`${eventId}/${id}.png`, png, { upsert: true, contentType: "image/png" });
        if (error) throw error;
        await setFlyerFiles(eventId, id, { image: true });
      } catch (e) {
        console.error(e);
        toast.warning(t("savedNoImage"));
        router.replace(`/dashboard/events/${eventId}/flyer?flyer=${id}`, { scroll: false });
        return;
      }
      toast.success(t("saved"));
      router.replace(`/dashboard/events/${eventId}/flyer?flyer=${id}`, { scroll: false });
      router.refresh();
    } finally {
      setBusy(null);
    }
  }

  const current = facts[locale];
  const artSrc = content.background === "art" ? artReady : null;

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)] lg:items-start">
      {/* ------------------------------------------------------------ controls */}
      <div className="order-2 space-y-5 lg:order-1">
        {!isPublic ? (
          <p className="flex gap-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
            <TriangleAlert className="mt-0.5 size-4 shrink-0" /> {t("notPublic")}
          </p>
        ) : null}

        <section className="space-y-3 rounded-2xl border bg-card p-4 shadow-xs" aria-labelledby="fl-ai">
          <h2 id="fl-ai" className="flex items-center gap-2 font-semibold"><Sparkles className="size-4 text-primary" /> {t("ai.title")}</h2>
          <p className="text-sm text-muted-foreground">{aiEnabled ? t("ai.description") : t("ai.disabled")}</p>
          <div className="flex items-end gap-2">
            <div className="flex-1 space-y-1.5">
              <Label htmlFor="fl-locale">{t("language")}</Label>
              <Select value={locale} onValueChange={(v) => setLocale(v as Locale)}>
                <SelectTrigger id="fl-locale" className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="en">English</SelectItem>
                  <SelectItem value="fr">Français</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <Button type="button" onClick={() => generate(generatedOnce ? variant + 1 : 0)} disabled={!aiEnabled || generating}>
              {generating ? <Loader2 className="size-4 animate-spin" /> : generatedOnce ? <RefreshCw className="size-4" /> : <Sparkles className="size-4" />}
              {generatedOnce ? t("ai.regenerate") : t("ai.generate")}
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">{t("ai.privacy")}</p>
        </section>

        <section className="space-y-3 rounded-2xl border bg-card p-4 shadow-xs" aria-labelledby="fl-design">
          <h2 id="fl-design" className="font-semibold">{t("design")}</h2>
          <fieldset>
            <legend className="mb-1.5 text-sm font-medium">{t("template")}</legend>
            <div className="grid grid-cols-3 gap-2">
              {TEMPLATES.map((id) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={template === id}
                  onClick={() => setTemplate(id)}
                  className={cn("rounded-lg border px-2 py-2 text-xs font-medium transition hover:bg-muted", template === id && "border-primary bg-primary/10 text-primary")}
                >
                  {t(`templates.${id}`)}
                </button>
              ))}
            </div>
          </fieldset>
          <fieldset>
            <legend className="mb-1.5 text-sm font-medium">{t("format")}</legend>
            <div className="grid grid-cols-3 gap-2">
              {FORMAT_IDS.map((id) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={format === id}
                  onClick={() => setFormat(id)}
                  className={cn("rounded-lg border px-2 py-2 text-xs font-medium transition hover:bg-muted", format === id && "border-primary bg-primary/10 text-primary")}
                >
                  {t(`formats.${id}`)}
                  <span className="block text-[10px] font-normal text-muted-foreground">{FORMATS[id].width}×{FORMATS[id].height}</span>
                </button>
              ))}
            </div>
          </fieldset>
          <div className="space-y-1.5">
            <Label htmlFor="fl-font">{t("fonts")}</Label>
            <Select value={content.fontPair} onValueChange={(v) => set("fontPair", v as FlyerContent["fontPair"])}>
              <SelectTrigger id="fl-font" className="w-full"><SelectValue /></SelectTrigger>
              <SelectContent>
                {FONT_PAIRS.map((id) => (
                  <SelectItem key={id} value={id}><span style={{ fontFamily: FONT_STACKS[id].display }}>{FONT_STACKS[id].label}</span></SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <fieldset>
            <legend className="mb-1.5 text-sm font-medium">{t("palette.title")}</legend>
            <div className="grid grid-cols-5 gap-2">
              {PALETTE_KEYS.map((k) => (
                <label key={k} className="flex flex-col items-center gap-1 text-[11px] text-muted-foreground">
                  <input
                    type="color"
                    value={content.palette[k]}
                    onChange={(e) => setPalette(k, e.target.value)}
                    className="h-9 w-full cursor-pointer rounded-md border bg-transparent p-0.5"
                    aria-label={t(`palette.${k}`)}
                  />
                  {t(`palette.${k}`)}
                </label>
              ))}
            </div>
          </fieldset>
          <fieldset>
            <legend className="mb-1.5 text-sm font-medium">{t("background.title")}</legend>
            <div className="grid grid-cols-3 gap-2">
              {BACKGROUNDS.map((id) => {
                const disabled = id === "cover" && !current.coverSrc;
                return (
                  <button
                    key={id}
                    type="button"
                    disabled={disabled}
                    aria-pressed={content.background === id}
                    onClick={() => {
                      set("background", id);
                      if (id === "art") requestArt(content);
                    }}
                    className={cn("rounded-lg border px-2 py-2 text-xs font-medium transition hover:bg-muted disabled:opacity-40", content.background === id && "border-primary bg-primary/10 text-primary")}
                  >
                    {t(`background.${id}`)}
                  </button>
                );
              })}
            </div>
            {content.background === "art" ? (
              <div className="mt-2 flex items-center justify-between gap-2 text-xs text-muted-foreground">
                <span>{artLoading ? t("background.artLoading") : t("background.artHelp")}</span>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={artLoading}
                  onClick={() => {
                    const next = { ...content, artSeed: (content.artSeed % 999_999) + 1 };
                    setContent(next);
                    requestArt(next);
                  }}
                >
                  {artLoading ? <Loader2 className="size-3.5 animate-spin" /> : <ImageIcon className="size-3.5" />} {t("background.newArt")}
                </Button>
              </div>
            ) : null}
            {!current.coverSrc ? <p className="mt-2 text-xs text-muted-foreground">{t("background.noCover")}</p> : null}
          </fieldset>
          <div className="flex flex-col gap-3">
            <label className="flex items-center justify-between gap-3 text-sm">
              {t("showQr")} <Switch checked={content.showQr} onCheckedChange={(v) => set("showQr", v)} />
            </label>
            <label className="flex items-center justify-between gap-3 text-sm">
              {t("showLogo")} <Switch checked={content.showLogo} onCheckedChange={(v) => set("showLogo", v)} />
            </label>
          </div>
        </section>

        <section className="space-y-3 rounded-2xl border bg-card p-4 shadow-xs" aria-labelledby="fl-text">
          <h2 id="fl-text" className="font-semibold">{t("text")}</h2>
          <div className="space-y-1.5">
            <Label htmlFor="fl-headline">{t("fields.headline")}</Label>
            <Input id="fl-headline" value={content.headline} maxLength={80} onChange={(e) => set("headline", e.target.value)} lang={locale} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="fl-sub">{t("fields.subheadline")}</Label>
            <Textarea id="fl-sub" rows={2} value={content.subheadline} maxLength={160} onChange={(e) => set("subheadline", e.target.value)} lang={locale} />
          </div>
          <fieldset className="space-y-2">
            <legend className="mb-1.5 text-sm font-medium">{t("fields.highlights")}</legend>
            {content.highlights.map((h, i) => (
              <Input
                key={i}
                value={h}
                maxLength={80}
                lang={locale}
                aria-label={t("fields.highlight", { n: i + 1 })}
                placeholder={t("fields.highlight", { n: i + 1 })}
                onChange={(e) => set("highlights", content.highlights.map((x, j) => (j === i ? e.target.value : x)))}
              />
            ))}
          </fieldset>
          <div className="space-y-1.5">
            <Label htmlFor="fl-cta">{t("fields.cta")}</Label>
            <Input id="fl-cta" value={content.cta} maxLength={40} placeholder={t("scan")} onChange={(e) => set("cta", e.target.value)} lang={locale} />
          </div>
        </section>
      </div>

      {/* ------------------------------------------------------------- preview */}
      <div className="order-1 space-y-3 lg:sticky lg:top-4 lg:order-2">
        <div className="flex flex-wrap items-center justify-end gap-2">
          <Button type="button" variant="outline" onClick={exportPng} disabled={busy !== null}>
            {busy === "png" ? <Loader2 className="size-4 animate-spin" /> : <Download className="size-4" />} PNG
          </Button>
          <Button type="button" variant="outline" onClick={exportPdf} disabled={busy !== null}>
            {busy === "pdf" ? <Loader2 className="size-4 animate-spin" /> : <FileDown className="size-4" />} PDF
          </Button>
          <Button type="button" onClick={save} disabled={busy !== null}>
            {busy === "save" ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />} {flyerId ? t("update") : t("save")}
          </Button>
        </div>
        <div ref={boxRef} className="w-full">
          <div
            className="relative mx-auto overflow-hidden rounded-xl border bg-muted shadow-sm"
            style={{ width: W * scale || "100%", height: H * scale || 320 }}
            aria-label={t("previewLabel")}
            role="img"
          >
            {scale ? (
              <div style={{ transform: `scale(${scale})`, transformOrigin: "top left", width: W, height: H }}>
                <FlyerCanvas ref={canvasRef} template={template} format={format} content={content} facts={current} artSrc={artSrc} scanLabel={t("scan")} />
              </div>
            ) : null}
            {generating || artLoading ? (
              <div className="absolute inset-0 grid place-items-center bg-background/40 backdrop-blur-[1px]">
                <Loader2 className="size-8 animate-spin text-primary" aria-label={t("working")} />
              </div>
            ) : null}
          </div>
        </div>
        <p className="text-center text-xs text-muted-foreground">{t("previewHelp")}</p>
      </div>
    </div>
  );
}
