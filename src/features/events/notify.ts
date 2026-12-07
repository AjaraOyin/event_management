import "server-only";
import { after } from "next/server";
import { sendEmail } from "@/lib/email";
import { eventNoticeEmail } from "@/lib/email/templates/event-notice";
import { publicEnv } from "@/lib/env.public";
import { createAdminClient } from "@/lib/supabase/admin";
import { registrationLinks } from "@/lib/tickets.server";

export function placeLabel(e: { location_type: string; venue: string | null; address: string | null }, onlineLabel: string) {
  if (e.location_type === "online") return onlineLabel;
  return [e.venue, e.address].filter(Boolean).join(", ") || onlineLabel;
}

/**
 * Emails everyone still registered (confirmed, waitlisted, pending) after an
 * event is cancelled or its time/place changed. Runs after the response is
 * sent so the organizer isn't kept waiting; each send goes through the quota.
 */
export function notifyRegistrants(eventId: string, kind: "cancelled" | "updated", reason?: string | null) {
  after(async () => {
    const db = createAdminClient();
    const { data: event } = await db
      .from("events")
      .select("id, slug, title, starts_at, timezone, location_type, venue, address, org:organizations!inner(id, name, primary_color, logo_url)")
      .eq("id", eventId)
      .single();
    if (!event) return;

    const { data: regs } = await db
      .from("registrations")
      .select("id, name, email, locale, token_version")
      .eq("event_id", eventId)
      // registrations keep their status when an event is cancelled (history), so this still finds them
      .in("status", kind === "cancelled" ? ["confirmed", "waitlisted", "pending_verification"] : ["confirmed", "waitlisted"]);

    for (const r of regs ?? []) {
      const url = kind === "updated" ? registrationLinks(event.slug, r).ticket : `${publicEnv.NEXT_PUBLIC_SITE_URL}/e/${event.slug}`;
      try {
        await sendEmail({
          type: kind === "cancelled" ? "event_cancelled" : "event_updated",
          orgId: event.org.id,
          eventId: event.id,
          locale: r.locale,
          priority: 3,
          message: eventNoticeEmail({
            kind,
            locale: r.locale,
            to: { email: r.email, name: r.name },
            brand: { orgName: event.org.name, color: event.org.primary_color, logoUrl: event.org.logo_url },
            event: { title: event.title, startsAt: event.starts_at, timezone: event.timezone, place: placeLabel(event, r.locale === "fr" ? "En ligne" : "Online") },
            reason,
            url,
          }),
        });
      } catch (e) {
        console.error("[notify] failed for", r.id, (e as Error).message);
      }
    }
  });
}
