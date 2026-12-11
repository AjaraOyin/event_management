"use client";

import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { AlertTriangle, ArrowLeft, Camera, CameraOff, CheckCircle2, Loader2, RotateCcw, ScanLine, Search, SwitchCamera, XCircle } from "lucide-react";
import { toast } from "sonner";
import type QrScannerType from "qr-scanner";
import { feedback, unlockAudio } from "@/components/checkin/feedback";
import { useLiveCounts, type Counts } from "@/components/checkin/use-live-counts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  manualCheckIn,
  recentCheckIns,
  scanTicket,
  searchAttendees,
  undoCheckIn,
  type AttendeeRow,
  type RecentCheckIn,
  type ScanResponse,
} from "@/features/checkin/actions";
import { cn } from "@/lib/utils";

type Overlay = (ScanResponse & { key: number }) | null;

const time = (iso?: string | null) =>
  iso ? new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "";

export function CheckInConsole({
  eventId,
  title,
  initialCounts,
  windowNote,
  scanningEnabled,
}: {
  eventId: string;
  title: string;
  initialCounts: Counts;
  windowNote: string | null;
  scanningEnabled: boolean;
}) {
  const t = useTranslations("checkin");
  const [counts] = useLiveCounts(eventId, initialCounts);
  const [tab, setTab] = useState<"scan" | "search">(scanningEnabled ? "scan" : "search");
  const [overlay, setOverlay] = useState<Overlay>(null);
  const [recent, setRecent] = useState<RecentCheckIn[]>([]);

  const refreshRecent = useCallback(() => {
    void recentCheckIns(eventId).then(setRecent);
  }, [eventId]);
  useEffect(() => refreshRecent(), [refreshRecent]);

  const show = useCallback(
    (res: ScanResponse) => {
      feedback(res.result === "ok" ? "success" : res.result === "already_checked_in" ? "warning" : "error");
      setOverlay({ ...res, key: Date.now() });
      if (res.result === "ok") refreshRecent();
    },
    [refreshRecent],
  );

  // auto-dismiss: quick for success so the line keeps moving
  useEffect(() => {
    if (!overlay) return;
    const id = setTimeout(() => setOverlay(null), overlay.result === "ok" ? 1800 : 3500);
    return () => clearTimeout(id);
  }, [overlay]);

  const pct = counts.confirmed ? Math.round((counts.checkedIn / counts.confirmed) * 100) : 0;

  return (
    <div className="mx-auto max-w-lg">
      <div className="mb-4 flex items-center gap-2">
        <Button asChild variant="ghost" size="icon" aria-label={t("back")}><Link href={`/dashboard/events/${eventId}`}><ArrowLeft className="size-5" /></Link></Button>
        <h1 className="min-w-0 flex-1 truncate text-lg font-semibold">{title}</h1>
      </div>

      <section aria-label={t("countsLabel")} className="mb-4 rounded-2xl border bg-card p-4">
        <div className="flex items-end justify-between">
          <div>
            <p className="text-sm text-muted-foreground">{t("checkedIn")}</p>
            <p className="text-4xl font-bold tabular-nums" aria-live="polite">{counts.checkedIn}<span className="text-xl text-muted-foreground"> / {counts.confirmed}</span></p>
          </div>
          <div className="text-right text-sm text-muted-foreground">
            <p>{pct}%</p>
            {counts.waitlist ? <p>{t("waitlist", { count: counts.waitlist })}</p> : null}
          </div>
        </div>
        <div className="mt-3 h-2 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-emerald-500 transition-all" style={{ width: `${pct}%` }} /></div>
      </section>

      {windowNote ? (
        <p className="mb-4 flex gap-2 rounded-xl bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-500/10 dark:text-amber-200">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" /> {windowNote}
        </p>
      ) : null}

      <div className="mb-4 grid grid-cols-2 rounded-xl bg-muted p-1" role="tablist">
        {(["scan", "search"] as const).map((k) => (
          <button
            key={k}
            role="tab"
            aria-selected={tab === k}
            disabled={k === "scan" && !scanningEnabled}
            onClick={() => setTab(k)}
            className={cn("flex items-center justify-center gap-2 rounded-lg py-2.5 text-sm font-medium text-muted-foreground disabled:opacity-40", tab === k && "bg-background text-foreground shadow-xs")}
          >
            {k === "scan" ? <ScanLine className="size-4" /> : <Search className="size-4" />} {t(`tabs.${k}`)}
          </button>
        ))}
      </div>

      {tab === "scan" ? <Scanner eventId={eventId} onResult={show} paused={Boolean(overlay)} /> : <ManualSearch eventId={eventId} onResult={show} />}

      {recent.length ? (
        <section className="mt-6" aria-labelledby="recent-heading">
          <h2 id="recent-heading" className="mb-2 text-sm font-semibold text-muted-foreground">{t("recent")}</h2>
          <ul className="divide-y rounded-xl border bg-card text-sm">
            {recent.map((r) => (
              <li key={r.id} className="flex items-center gap-2 px-3 py-2">
                <CheckCircle2 className="size-4 shrink-0 text-emerald-600" />
                <span className="min-w-0 flex-1 truncate">{r.name}</span>
                <span className="text-xs text-muted-foreground">{t(`methods.${r.method}` as "methods.ticket")} · {time(r.at)}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {overlay ? <ResultOverlay overlay={overlay} onClose={() => setOverlay(null)} /> : null}
    </div>
  );
}

function ResultOverlay({ overlay, onClose }: { overlay: NonNullable<Overlay>; onClose: () => void }) {
  const t = useTranslations("checkin");
  const ok = overlay.result === "ok";
  const warn = overlay.result === "already_checked_in";
  const Icon = ok ? CheckCircle2 : warn ? AlertTriangle : XCircle;
  return (
    <button
      type="button"
      onClick={onClose}
      aria-live="assertive"
      className={cn(
        "fixed inset-0 z-50 flex flex-col items-center justify-center gap-4 p-8 text-center text-white animate-in fade-in zoom-in-95 duration-150",
        // 700 shades: white text stays above 4.5:1 even for the small lines
        ok ? "bg-emerald-700" : warn ? "bg-amber-700" : "bg-red-700",
      )}
    >
      <Icon className="size-32 drop-shadow-lg" strokeWidth={2.5} />
      <p className="text-4xl font-extrabold tracking-tight">{t(`results.${overlay.result}.title`)}</p>
      {overlay.name ? <p className="text-2xl font-semibold">{overlay.name}</p> : null}
      <p className="max-w-sm text-lg">
        {t(`results.${overlay.result}.body`, { time: time(overlay.checkedInAt), event: overlay.otherEvent ?? "" })}
      </p>
      <p className="mt-6 text-sm">{t("tapToContinue")}</p>
    </button>
  );
}

function Scanner({ eventId, onResult, paused }: { eventId: string; onResult: (r: ScanResponse) => void; paused: boolean }) {
  const t = useTranslations("checkin");
  const videoRef = useRef<HTMLVideoElement>(null);
  const scannerRef = useRef<QrScannerType | null>(null);
  const lastRef = useRef<{ value: string; at: number }>({ value: "", at: 0 });
  const busyRef = useRef(false);
  const pausedRef = useRef(paused);
  const [running, setRunning] = useState(false);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cameras, setCameras] = useState(0);

  useEffect(() => {
    pausedRef.current = paused;
  }, [paused]);

  const handle = useCallback(
    async (value: string) => {
      const now = Date.now();
      // ignore the same code for 4s (the camera sees it many times a second)
      if (busyRef.current || pausedRef.current || (value === lastRef.current.value && now - lastRef.current.at < 4000)) return;
      lastRef.current = { value, at: now };
      busyRef.current = true;
      try {
        onResult(await scanTicket(eventId, value));
      } catch {
        toast.error(t("networkError"));
      } finally {
        busyRef.current = false;
      }
    },
    [eventId, onResult, t],
  );

  const start = async () => {
    unlockAudio();
    setStarting(true);
    setError(null);
    try {
      const QrScanner = (await import("qr-scanner")).default;
      if (!(await QrScanner.hasCamera())) throw new Error("noCamera");
      scannerRef.current ??= new QrScanner(videoRef.current!, (r) => void handle(r.data), {
        preferredCamera: "environment",
        highlightScanRegion: true,
        highlightCodeOutline: true,
        maxScansPerSecond: 8,
        returnDetailedScanResult: true,
      });
      await scannerRef.current.start();
      setCameras((await QrScanner.listCameras()).length);
      setRunning(true);
    } catch (e) {
      setError((e as Error).message === "noCamera" ? t("noCamera") : t("cameraBlocked"));
    } finally {
      setStarting(false);
    }
  };

  const stop = () => {
    scannerRef.current?.stop();
    setRunning(false);
  };

  const cameraIndex = useRef(0);
  const flip = async () => {
    const s = scannerRef.current;
    if (!s) return;
    const QrScanner = (await import("qr-scanner")).default;
    const list = await QrScanner.listCameras(true);
    if (list.length < 2) return;
    cameraIndex.current = (cameraIndex.current + 1) % list.length;
    await s.setCamera(list[cameraIndex.current].id);
  };

  useEffect(() => () => scannerRef.current?.destroy(), []);

  return (
    <div>
      <div className="relative aspect-square overflow-hidden rounded-2xl bg-black">
        <video ref={videoRef} className="size-full object-cover" muted playsInline />
        {!running ? (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 p-6 text-center text-white">
            <Camera className="size-12 opacity-80" />
            {error ? <p className="text-sm text-red-200">{error}</p> : <p className="text-sm opacity-80">{t("cameraHint")}</p>}
            <Button size="lg" className="h-14 px-8 text-lg" onClick={start} disabled={starting}>
              {starting ? <Loader2 className="size-5 animate-spin" /> : <Camera className="size-5" />} {t("startCamera")}
            </Button>
          </div>
        ) : null}
      </div>
      {running ? (
        <div className="mt-3 flex gap-2">
          <Button variant="outline" className="h-12 flex-1" onClick={stop}><CameraOff className="size-4" /> {t("stopCamera")}</Button>
          {cameras > 1 ? <Button variant="outline" className="h-12" onClick={flip} aria-label={t("switchCamera")}><SwitchCamera className="size-5" /></Button> : null}
        </div>
      ) : null}
    </div>
  );
}

function ManualSearch({ eventId, onResult }: { eventId: string; onResult: (r: ScanResponse) => void }) {
  const t = useTranslations("checkin");
  const ts = useTranslations("registrationStatus");
  const [q, setQ] = useState("");
  const [rows, setRows] = useState<AttendeeRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [pending, startTransition] = useTransition();

  const load = useCallback(async (query: string) => {
    setLoading(true);
    setRows(await searchAttendees(eventId, query));
    setLoading(false);
  }, [eventId]);

  useEffect(() => {
    const id = setTimeout(() => void load(q), 250);
    return () => clearTimeout(id);
  }, [q, load]);

  return (
    <div>
      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("searchPlaceholder")} aria-label={t("searchPlaceholder")} className="h-12 pl-9 text-base" autoFocus />
        {loading ? <Loader2 className="absolute top-1/2 right-3 size-4 -translate-y-1/2 animate-spin text-muted-foreground" /> : null}
      </div>
      <ul className="mt-3 divide-y rounded-xl border bg-card">
        {rows.map((r) => (
          <li key={r.id} className="flex items-center gap-3 px-3 py-3">
            <div className="min-w-0 flex-1">
              <p className="truncate font-medium">{r.name}</p>
              <p className="truncate text-xs text-muted-foreground">{r.email}{r.status !== "confirmed" ? ` · ${ts(r.status as "confirmed")}` : ""}</p>
            </div>
            {r.checkedInAt ? (
              <div className="flex items-center gap-1">
                <span className="text-xs font-medium text-emerald-700 dark:text-emerald-400">✓ {time(r.checkedInAt)}</span>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={t("undo", { name: r.name })}
                  disabled={pending}
                  onClick={() =>
                    startTransition(async () => {
                      const res = await undoCheckIn(eventId, r.id);
                      if (res.ok) {
                        toast.success(t("undone", { name: r.name }));
                        await load(q);
                      }
                    })
                  }
                >
                  <RotateCcw className="size-4" />
                </Button>
              </div>
            ) : (
              <Button
                className="h-10"
                disabled={pending || r.status !== "confirmed"}
                onClick={() =>
                  startTransition(async () => {
                    unlockAudio();
                    onResult(await manualCheckIn(eventId, r.id));
                    await load(q);
                  })
                }
              >
                {t("checkInButton")}
              </Button>
            )}
          </li>
        ))}
        {!rows.length && !loading ? <li className="px-3 py-6 text-center text-sm text-muted-foreground">{t("noMatches")}</li> : null}
      </ul>
    </div>
  );
}
