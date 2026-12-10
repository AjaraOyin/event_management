"use server";

import { z } from "zod";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { createAdminClient } from "@/lib/supabase/admin";
import { registrationFromToken } from "@/lib/tickets.server";
import { feedbackOpen } from "@/features/cron/windows";
import { feedbackSchema, type FeedbackInput } from "./schema";

export type FeedbackResult = { ok: true } | { ok: false; error: "invalid" | "rateLimited" | "closed" | "generic" };

/**
 * Saves (or updates) a registrant's rating via the signed feedback link.
 * One row per registration; sending again replaces the earlier answer.
 */
export async function submitFeedback(token: string, input: FeedbackInput): Promise<FeedbackResult> {
  if (!z.string().max(200).safeParse(token).success) return { ok: false, error: "invalid" };
  if (!(await rateLimit(`feedback:ip:${await clientIp()}`, 20, 600))) return { ok: false, error: "rateLimited" };

  const parsed = feedbackSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "invalid" };

  const reg = await registrationFromToken("feedback", token);
  if (!reg || reg.status !== "confirmed" || reg.event.status === "cancelled") return { ok: false, error: "invalid" };
  if (!feedbackOpen(reg.event.starts_at, reg.event.ends_at, new Date())) return { ok: false, error: "closed" };

  const { error } = await createAdminClient()
    .from("feedback")
    .upsert(
      { event_id: reg.event.id, registration_id: reg.id, rating: parsed.data.rating, comment: parsed.data.comment ?? null, created_at: new Date().toISOString() },
      { onConflict: "registration_id" },
    );
  if (error) {
    console.error("[feedback] save failed", error.message);
    return { ok: false, error: "generic" };
  }
  return { ok: true };
}
