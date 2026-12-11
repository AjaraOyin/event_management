"use client";

import { useRef, useState } from "react";
import Image from "next/image";
import imageCompression from "browser-image-compression";
import { useTranslations } from "next-intl";
import { ImagePlus, Loader2, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { createClient } from "@/lib/supabase/client";
import { coverUrl } from "@/lib/storage";

/**
 * Compresses the photo in the browser (max 1600px, WebP) before uploading,
 * which keeps us far inside the free Storage quota and makes pages fast.
 * Upload permission is enforced by the Storage RLS policy (org staff only).
 */
export function CoverUpload({ orgId, value, onChange }: { orgId: string; value: string | null; onChange: (path: string | null) => void }) {
  const t = useTranslations("eventForm.cover");
  const [busy, setBusy] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const url = coverUrl(value);

  const upload = async (file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith("image/")) return void toast.error(t("notImage"));
    if (file.size > 15 * 1024 * 1024) return void toast.error(t("tooBig"));
    setBusy(true);
    try {
      // No web worker: the library would load its worker code from a CDN, which
      // our CSP blocks (and shouldn't allow). One image on the main thread is fine.
      const compressed = await imageCompression(file, { maxWidthOrHeight: 1600, maxSizeMB: 0.6, fileType: "image/webp", useWebWorker: false });
      const path = `${orgId}/${crypto.randomUUID()}.webp`;
      const { error } = await createClient().storage.from("event-covers").upload(path, compressed, { contentType: "image/webp", cacheControl: "31536000" });
      if (error) throw error;
      onChange(path);
    } catch {
      toast.error(t("failed"));
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  return (
    <div>
      {url ? (
        <div className="group relative aspect-[2/1] overflow-hidden rounded-xl border bg-muted">
          <Image src={url} alt="" fill sizes="(max-width: 768px) 100vw, 640px" className="object-cover" />
          <div className="absolute inset-x-0 bottom-0 flex justify-end gap-2 bg-gradient-to-t from-black/60 to-transparent p-3">
            <Button type="button" size="sm" variant="secondary" onClick={() => inputRef.current?.click()} disabled={busy}>
              {busy ? <Loader2 className="size-4 animate-spin" /> : <ImagePlus className="size-4" />} {t("replace")}
            </Button>
            <Button type="button" size="sm" variant="secondary" onClick={() => onChange(null)} aria-label={t("remove")}>
              <Trash2 className="size-4" />
            </Button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          disabled={busy}
          className="flex aspect-[2/1] w-full flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed text-sm text-muted-foreground transition hover:border-primary hover:text-foreground"
        >
          {busy ? <Loader2 className="size-6 animate-spin" /> : <ImagePlus className="size-6" />}
          <span className="font-medium">{busy ? t("uploading") : t("add")}</span>
          <span className="text-xs">{t("help")}</span>
        </button>
      )}
      <input ref={inputRef} type="file" accept="image/*" className="sr-only" aria-label={t("add")} onChange={(e) => upload(e.target.files?.[0])} />
    </div>
  );
}
