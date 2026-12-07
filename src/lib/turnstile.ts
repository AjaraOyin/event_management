import "server-only";
import { serverEnv } from "@/lib/env.server";

/**
 * Verifies a Cloudflare Turnstile token (free CAPTCHA). Locally the official
 * always-pass test keys are used, so this round-trips without friction.
 */
export async function verifyTurnstile(token: string | null | undefined, ip?: string) {
  if (!token) return false;
  try {
    const body = new URLSearchParams({ secret: serverEnv().TURNSTILE_SECRET_KEY, response: token });
    if (ip && ip !== "unknown") body.set("remoteip", ip);
    const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", { method: "POST", body });
    const data = (await res.json()) as { success?: boolean };
    return data.success === true;
  } catch (e) {
    console.error("[turnstile] verification request failed:", (e as Error).message);
    return false;
  }
}
