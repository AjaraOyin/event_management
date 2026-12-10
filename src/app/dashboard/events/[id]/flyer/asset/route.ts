import { getManagedEvent } from "@/features/events/access";
import { publicEnv } from "@/lib/env.public";
import { rateLimit } from "@/lib/rate-limit";
import { coverUrl } from "@/lib/storage";

/**
 * Same-origin image proxy for the flyer editor. The PNG export draws the flyer
 * onto a canvas, and cross-origin images would "taint" it, so every picture on a
 * flyer (cover, org logo, generated art) is served from our own origin.
 */

const MAX_BYTES = 8 * 1024 * 1024;
const HEX = /^[0-9a-f]{6}$/i;

function artUrl(sp: URLSearchParams) {
  const mood = (sp.get("mood") ?? "").replace(/[^\p{L}\p{N} -]/gu, "").slice(0, 40) || "vibrant";
  const colors = [sp.get("c1"), sp.get("c2"), sp.get("c3")].filter((c): c is string => !!c && HEX.test(c)).map((c) => `#${c}`);
  const seed = Math.min(Math.max(parseInt(sp.get("seed") ?? "1", 10) || 1, 0), 1_000_000);
  const w = Math.min(Math.max(parseInt(sp.get("w") ?? "1080", 10) || 1080, 256), 1240);
  const h = Math.min(Math.max(parseInt(sp.get("h") ?? "1080", 10) || 1080, 256), 1920);
  // Only the mood word and colours leave our servers, never event or registrant data
  const prompt = `abstract background art, ${mood} mood, smooth shapes and soft texture, colour palette ${colors.join(" ")}, no text, no letters, no people`;
  return `https://image.pollinations.ai/prompt/${encodeURIComponent(prompt)}?width=${w}&height=${h}&seed=${seed}&nologo=true`;
}

export async function GET(request: Request, { params }: RouteContext<"/dashboard/events/[id]/flyer/asset">) {
  const { id } = await params;
  const managed = await getManagedEvent(id);
  if (!managed) return new Response("Not found", { status: 404 });
  const { ctx, event } = managed;
  const sp = new URL(request.url).searchParams;
  const kind = sp.get("kind");

  let source: string | null = null;
  if (kind === "cover") source = coverUrl(event.cover_path);
  else if (kind === "logo") {
    // only our own Storage, so this can't be used to fetch arbitrary URLs
    const ours = `${publicEnv.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/`;
    source = ctx.org.logo_url?.startsWith(ours) ? ctx.org.logo_url : null;
  } else if (kind === "art") {
    if (!(await rateLimit(`flyer-art:${ctx.user.id}`, 20, 3600))) return new Response("Too many requests", { status: 429 });
    source = artUrl(sp);
  }
  if (!source) return new Response("Not found", { status: 404 });

  try {
    const res = await fetch(source, { signal: AbortSignal.timeout(kind === "art" ? 60_000 : 15_000), cache: "no-store" });
    const type = res.headers.get("content-type") ?? "";
    if (!res.ok || !type.startsWith("image/")) return new Response("Image unavailable", { status: 502 });
    const body = await res.arrayBuffer();
    if (body.byteLength > MAX_BYTES) return new Response("Image too large", { status: 502 });
    return new Response(body, {
      headers: {
        "Content-Type": type,
        "Cache-Control": "private, max-age=86400",
        "X-Content-Type-Options": "nosniff",
        // logos may be SVG and art comes from a third party: served from our
        // origin, so make sure nothing inside can ever run as a page
        "Content-Security-Policy": "default-src 'none'; img-src data:; style-src 'unsafe-inline'; sandbox",
      },
    });
  } catch (error) {
    console.error(`[flyer-asset] ${kind} failed:`, (error as Error).message);
    return new Response("Image unavailable", { status: 502 });
  }
}
