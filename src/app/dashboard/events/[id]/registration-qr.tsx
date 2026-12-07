import { Download } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { CopyButton } from "@/components/copy-button";
import { Button } from "@/components/ui/button";
import { qrSvg } from "@/lib/qr";

/** Registration QR: points to the public event page. Printed on flyers too. */
export async function RegistrationQr({ url, slug, isPublic }: { url: string; slug: string; isPublic: boolean }) {
  const t = await getTranslations("eventPage.qr");
  const svg = await qrSvg(url);

  return (
    <section className="rounded-2xl border bg-card p-5 shadow-xs" aria-labelledby="qr-heading">
      <h2 id="qr-heading" className="font-semibold">{t("title")}</h2>
      <p className="mt-1 text-sm text-muted-foreground">{isPublic ? t("description") : t("notPublic")}</p>
      <div
        className="mx-auto mt-4 w-44 rounded-xl border bg-white p-2 [&_svg]:h-auto [&_svg]:w-full"
        role="img"
        aria-label={t("alt", { url })}
        dangerouslySetInnerHTML={{ __html: svg }}
      />
      <div className="mt-4 flex items-center gap-2 rounded-lg bg-muted px-3 py-2 text-sm">
        <span className="min-w-0 flex-1 truncate font-mono text-xs">{url}</span>
        <CopyButton value={url} />
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <Button asChild variant="outline" size="sm"><a href={`/e/${slug}/qr?format=png&download=1`}><Download className="size-4" /> PNG</a></Button>
        <Button asChild variant="outline" size="sm"><a href={`/e/${slug}/qr?format=svg&download=1`}><Download className="size-4" /> SVG</a></Button>
      </div>
    </section>
  );
}
