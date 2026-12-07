import { NextResponse } from "next/server";
import { getPublicEvent } from "@/features/public/event";
import { publicEnv } from "@/lib/env.public";
import { buildIcs } from "@/lib/ics";
import { htmlToText } from "@/lib/sanitize";

/** "Add to calendar" download (.ics), works with Apple, Outlook and Google. */
export async function GET(_request: Request, { params }: RouteContext<"/e/[slug]/calendar.ics">) {
  const { slug } = await params;
  const event = await getPublicEvent(slug);
  if (!event || event.status === "draft" || event.status === "pending_approval") {
    return new NextResponse("Not found", { status: 404 });
  }
  const url = `${publicEnv.NEXT_PUBLIC_SITE_URL}/e/${event.slug}`;
  const ics = buildIcs({
    uid: `${event.id}@gather`,
    title: event.title,
    description: `${htmlToText(event.description_html, 1500)}\n\n${url}`.trim(),
    location: event.location_type === "online" ? url : [event.venue, event.address].filter(Boolean).join(", "),
    url,
    start: event.starts_at,
    end: event.ends_at,
    organizerName: event.contact_name ?? event.org.name,
    organizerEmail: event.contact_email ?? undefined,
    cancelled: event.status === "cancelled",
  });
  return new NextResponse(ics, {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": `attachment; filename="${event.slug}.ics"`,
      "Cache-Control": "public, max-age=300",
    },
  });
}
