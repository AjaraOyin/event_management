import { NextResponse } from "next/server";
import { qrPng } from "@/lib/qr";
import { registrationFromToken, registrationLinks } from "@/lib/tickets.server";

/** Ticket QR as PNG (embedded in confirmation emails, downloadable from the ticket page). */
export async function GET(_request: Request, { params }: RouteContext<"/e/[slug]/ticket/[token]/qr.png">) {
  const { slug, token } = await params;
  const reg = await registrationFromToken("ticket", token);
  if (!reg || reg.event.slug !== slug || reg.status !== "confirmed") return new NextResponse("Not found", { status: 404 });

  const png = await qrPng(registrationLinks(slug, reg).ticket, 600);
  return new NextResponse(new Uint8Array(png), {
    headers: {
      "Content-Type": "image/png",
      // private: tickets are personal; short cache so a cancelled ticket stops rendering soon
      "Cache-Control": "private, max-age=300",
      "X-Robots-Tag": "noindex",
    },
  });
}
