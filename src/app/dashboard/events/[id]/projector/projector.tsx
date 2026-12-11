"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Maximize, Minimize, X } from "lucide-react";
import { useLiveCounts, type Counts } from "@/components/checkin/use-live-counts";
import { getVenueQr } from "@/features/checkin/actions";
import { accessibleOn } from "@/lib/brand";

type Qr = Awaited<ReturnType<typeof getVenueQr>>;

/**
 * Full-screen venue QR for self check-in. The code changes every 30 seconds
 * and only exists during the check-in window, so a photo shared with someone
 * at home stops working within minutes.
 */
export function Projector({ eventId, title, orgName, color, initialCounts }: { eventId: string; title: string; orgName: string; color: string; initialCounts: Counts }) {
  const t = useTranslations("projector");
  const [qr, setQr] = useState<Qr>(null);
  const [left, setLeft] = useState(30);
  const [full, setFull] = useState(false);
  const [counts] = useLiveCounts(eventId, initialCounts);

  const refresh = useCallback(async () => {
    try {
      const next = await getVenueQr(eventId);
      setQr(next);
      if (next && "refreshIn" in next && next.refreshIn) setLeft(next.refreshIn);
      else setLeft(30);
    } catch {
      setLeft(5); // network hiccup: try again soon
    }
  }, [eventId]);

  useEffect(() => {
    const first = setTimeout(() => void refresh(), 0); // initial fetch, then every 30 s
    const id = setInterval(() => {
      setLeft((s) => {
        if (s <= 1) {
          void refresh();
          return 30;
        }
        return s - 1;
      });
    }, 1000);
    return () => {
      clearTimeout(first);
      clearInterval(id);
    };
  }, [refresh]);

  useEffect(() => {
    const onChange = () => setFull(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);

  const toggleFull = () => (document.fullscreenElement ? void document.exitFullscreen() : void document.documentElement.requestFullscreen?.());

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-white text-neutral-950">
      <div className="h-3" style={{ backgroundColor: color }} />
      <div className="absolute top-5 right-5 flex gap-2">
        <button onClick={toggleFull} className="rounded-full bg-neutral-100 p-3 hover:bg-neutral-200" aria-label={full ? t("exitFullscreen") : t("fullscreen")}>
          {full ? <Minimize className="size-5" /> : <Maximize className="size-5" />}
        </button>
        <Link href={`/dashboard/events/${eventId}`} className="rounded-full bg-neutral-100 p-3 hover:bg-neutral-200" aria-label={t("close")}><X className="size-5" /></Link>
      </div>

      <div className="flex flex-1 flex-col items-center justify-center gap-6 p-6 text-center lg:flex-row lg:gap-16">
        <div className="max-w-xl lg:text-left">
          <p className="text-xl font-medium text-neutral-500">{orgName}</p>
          <h1 className="mt-2 text-4xl font-extrabold tracking-tight text-balance sm:text-6xl">{title}</h1>
          <p className="mt-6 text-2xl font-semibold" style={{ color: accessibleOn(color, "#ffffff") }}>{t("scanToCheckIn")}</p>
          <p className="mt-2 text-lg text-neutral-500">{t("instructions")}</p>
          <p className="mt-8 text-3xl font-bold tabular-nums">{t("count", { checkedIn: counts.checkedIn, confirmed: counts.confirmed })}</p>
        </div>

        <div className="flex flex-col items-center">
          {qr?.state === "open" && "svg" in qr ? (
            <>
              <div
                className="w-[min(70vh,80vw)] max-w-[640px] rounded-3xl border-4 p-4 [&_svg]:h-auto [&_svg]:w-full"
                style={{ borderColor: color }}
                role="img"
                aria-label={t("qrAlt")}
                dangerouslySetInnerHTML={{ __html: qr.svg }}
              />
              <div className="mt-4 h-2 w-64 overflow-hidden rounded-full bg-neutral-200" aria-hidden="true">
                <div className="h-full rounded-full transition-[width] duration-1000 ease-linear" style={{ width: `${(left / 30) * 100}%`, backgroundColor: color }} />
              </div>
              <p className="mt-2 text-sm text-neutral-500">{t("refreshes", { seconds: left })}</p>
            </>
          ) : (
            <div className="flex aspect-square w-[min(60vh,80vw)] max-w-[560px] flex-col items-center justify-center rounded-3xl border-4 border-dashed border-neutral-300 p-8 text-2xl font-semibold text-neutral-500">
              {qr === null ? t("loading") : qr.state === "notYet" ? t("notYet", { time: new Date(qr.opensAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) }) : qr.state === "ended" ? t("ended") : qr.state === "disabled" ? t("disabled") : t("inactive")}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
