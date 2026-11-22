"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { publicEnv } from "@/lib/env.public";
import { safeNextPath } from "@/lib/auth/safe-redirect";
import { syncLocaleAfterSignIn } from "@/lib/auth/sync-locale";

export type LoginErrorCode = "invalidEmail" | "invalidCode" | "rateLimited" | "generic";
export type ActionResult = { ok: true } | { ok: false; error: LoginErrorCode };

const emailSchema = z.object({
  email: z.email().max(254).transform((e) => e.trim().toLowerCase()),
  next: z.string().optional(),
});

/** Sends a magic link + 6-digit code to the given email. */
export async function sendMagicLink(input: { email: string; next?: string }): Promise<ActionResult> {
  const parsed = emailSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "invalidEmail" };

  const next = safeNextPath(parsed.data.next);
  const confirmUrl = new URL("/auth/confirm", publicEnv.NEXT_PUBLIC_SITE_URL);
  confirmUrl.searchParams.set("next", next);

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithOtp({
    email: parsed.data.email,
    options: { emailRedirectTo: confirmUrl.toString(), shouldCreateUser: true },
  });

  if (error) {
    if (error.status === 429) return { ok: false, error: "rateLimited" };
    console.error("[login] signInWithOtp failed:", error.message);
    return { ok: false, error: "generic" };
  }
  return { ok: true };
}

const codeSchema = z.object({
  email: z.email().transform((e) => e.trim().toLowerCase()),
  code: z.string().regex(/^\d{6}$/),
  next: z.string().optional(),
});

/** Verifies the 6-digit code from the email (handy when the link opens on another device). */
export async function verifyEmailCode(input: { email: string; code: string; next?: string }): Promise<ActionResult> {
  const parsed = codeSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "invalidCode" };

  const supabase = await createClient();
  const { data, error } = await supabase.auth.verifyOtp({
    email: parsed.data.email,
    token: parsed.data.code,
    type: "email",
  });

  if (error || !data.user) {
    if (error?.status === 429) return { ok: false, error: "rateLimited" };
    return { ok: false, error: "invalidCode" };
  }

  await syncLocaleAfterSignIn(supabase, data.user.id);
  redirect(safeNextPath(parsed.data.next));
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/");
}
