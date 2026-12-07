"use client";

import { useSyncExternalStore } from "react";
import { useTranslations } from "next-intl";
import { Mail, Share2 } from "lucide-react";
import { CopyButton } from "@/components/copy-button";
import { Button } from "@/components/ui/button";

const canShare = () => typeof navigator !== "undefined" && typeof navigator.share === "function";

/** Native share sheet on phones; explicit links elsewhere. */
export function ShareButtons({ url, title }: { url: string; title: string }) {
  const t = useTranslations("public.event.share");
  const native = useSyncExternalStore(() => () => {}, canShare, () => false);
  const text = encodeURIComponent(`${title} ${url}`);

  if (native) {
    return (
      <Button variant="outline" className="w-full" onClick={() => navigator.share({ title, url }).catch(() => {})}>
        <Share2 className="size-4" /> {t("share")}
      </Button>
    );
  }

  const links = [
    { label: "WhatsApp", href: `https://wa.me/?text=${text}` },
    { label: "X", href: `https://twitter.com/intent/tweet?text=${encodeURIComponent(title)}&url=${encodeURIComponent(url)}` },
    { label: "LinkedIn", href: `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(url)}` },
    { label: "Facebook", href: `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}` },
  ];

  return (
    <div className="space-y-2">
      <div className="grid grid-cols-2 gap-2">
        {links.map((l) => (
          <Button key={l.label} asChild variant="outline" size="sm">
            <a href={l.href} target="_blank" rel="noopener noreferrer">{l.label}</a>
          </Button>
        ))}
      </div>
      <div className="flex gap-2">
        <Button asChild variant="outline" size="sm" className="flex-1">
          <a href={`mailto:?subject=${encodeURIComponent(title)}&body=${encodeURIComponent(url)}`}><Mail className="size-4" /> {t("email")}</a>
        </Button>
        <div className="flex-1 rounded-md border"><CopyButton value={url} label={t("copyLink")} /></div>
      </div>
    </div>
  );
}
