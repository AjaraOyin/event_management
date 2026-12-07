import { NextResponse, type NextRequest } from "next/server";
import { publicEnv } from "@/lib/env.public";
import { qrPng, qrSvg } from "@/lib/qr";
import { SLUG_RE } from "@/lib/slug";

/**
 * Registration QR for an event's public link, as PNG or SVG.
 * Doesn't touch the database: it only encodes the public URL, so it can't be
 * used to find out whether a draft event exists.
 */
export async function GET(request: NextRequest, { params }: RouteContext<"/e/[slug]/qr">) {
  const { slug } = await params;
  if (!SLUG_RE.test(slug) || slug.length > 80) return new NextResponse("Not found", { status: 404 });

  const url = `${publicEnv.NEXT_PUBLIC_SITE_URL}/e/${slug}`;
  const format = request.nextUrl.searchParams.get("format") === "svg" ? "svg" : "png";
  const download = request.nextUrl.searchParams.get("download") === "1";
  const headers: Record<string, string> = { "Cache-Control": "public, max-age=86400, immutable" };
  if (download) headers["Content-Disposition"] = `attachment; filename="qr-${slug}.${format}"`;

  if (format === "svg") {
    return new NextResponse(await qrSvg(url), { headers: { ...headers, "Content-Type": "image/svg+xml" } });
  }
  return new NextResponse(new Uint8Array(await qrPng(url)), { headers: { ...headers, "Content-Type": "image/png" } });
}
