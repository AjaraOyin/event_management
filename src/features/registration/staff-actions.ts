"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { fail, ok, type ActionResult } from "@/lib/action-result";
import { logAudit } from "@/lib/audit";
import { createAdminClient } from "@/lib/supabase/admin";
import { getManagedEvent } from "@/features/events/access";
import { cancelAndPromote, EVENT_EMAIL_COLUMNS, sendTicketEmail } from "./service";

async function regOfEvent(eventId: string, registrationId: string) {
  if (!z.uuid().safeParse(registrationId).success) return null;
  const { data } = await createAdminClient()
    .from("registrations")
    .select("id, event_id, name, email, locale, status, token_version")
    .eq("id", registrationId)
    .maybeSingle();
  return data && data.event_id === eventId ? data : null;
}

/** Organizer cancels someone's registration (the waitlist moves up, as for self-cancellation). */
export async function staffCancelRegistration(eventId: string, registrationId: string): Promise<ActionResult<{ promoted: boolean }>> {
  const managed = await getManagedEvent(eventId);
  if (!managed) return fail("forbidden");
  const reg = await regOfEvent(eventId, registrationId);
  if (!reg) return fail("notFound");
  if (reg.status === "cancelled") return ok({ promoted: false });

  const promoted = await cancelAndPromote(reg.id);
  await logAudit({
    orgId: managed.ctx.org.id, actorId: managed.ctx.user.id, action: "registration.cancel_by_staff",
    entityType: "registrations", entityId: reg.id, metadata: { email: reg.email, promoted: Boolean(promoted) },
  });
  revalidatePath(`/dashboard/events/${eventId}/registrations`);
  return ok({ promoted: Boolean(promoted) });
}

/** Re-sends the ticket (or waitlist notice) to the registered address only. */
export async function staffResendTicket(eventId: string, registrationId: string): Promise<ActionResult> {
  const managed = await getManagedEvent(eventId);
  if (!managed) return fail("forbidden");
  const reg = await regOfEvent(eventId, registrationId);
  if (!reg || (reg.status !== "confirmed" && reg.status !== "waitlisted")) return fail("invalid");

  const { data: event } = await createAdminClient()
    .from("events")
    .select(`${EVENT_EMAIL_COLUMNS}, org:organizations!inner(id, name, primary_color, logo_url)`)
    .eq("id", eventId)
    .single();
  if (!event) return fail("notFound");
  const res = await sendTicketEmail(reg.status, reg, event, event.org);
  if (!res || res.status === "failed") return fail("emailFailed");

  await logAudit({ orgId: managed.ctx.org.id, actorId: managed.ctx.user.id, action: "registration.resend_ticket", entityType: "registrations", entityId: reg.id });
  return ok(undefined);
}
