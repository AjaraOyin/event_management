import "server-only";
import { cookies } from "next/headers";
import { LOCALE_COOKIE } from "@/i18n/config";
import type { createClient } from "@/lib/supabase/server";

/**
 * After sign-in: if the user saved a language on their profile, apply it;
 * otherwise save the language they're currently browsing in.
 */
export async function syncLocaleAfterSignIn(supabase: Awaited<ReturnType<typeof createClient>>, userId: string) {
  const cookieStore = await cookies();
  const { data: profile } = await supabase.from("profiles").select("locale").eq("id", userId).single();
  const current = cookieStore.get(LOCALE_COOKIE)?.value;

  if (profile?.locale) {
    cookieStore.set(LOCALE_COOKIE, profile.locale, { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax" });
  } else if (current === "en" || current === "fr") {
    await supabase.from("profiles").update({ locale: current }).eq("id", userId);
  }
}
