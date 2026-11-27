"use server";

import { revalidatePath } from "next/cache";
import { fail, fromPgError, ok, type ActionResult } from "@/lib/action-result";
import { publicEnv } from "@/lib/env.public";
import { getAdminContext } from "@/lib/org/context";
import { createClient } from "@/lib/supabase/server";
import { settingsSchema, type SettingsInput } from "./schema";

export async function updateSettings(input: SettingsInput): Promise<ActionResult> {
  const ctx = await getAdminContext();
  if (!ctx) return fail("forbidden");
  const parsed = settingsSchema.safeParse(input);
  if (!parsed.success) {
    const fields = Object.fromEntries(parsed.error.issues.map((i) => [String(i.path[0]), i.code]));
    return fail("invalid", { fields });
  }

  const supabase = await createClient();
  const { error } = await supabase
    .from("organizations")
    .update({ ...parsed.data, allowed_email_domains: [...new Set(parsed.data.allowed_email_domains)] })
    .eq("id", ctx.org.id);
  if (error) return fail(fromPgError(error));

  revalidatePath("/", "layout");
  return ok(undefined);
}

/**
 * Saves the logo URL after the browser uploaded the file straight to Storage
 * (the upload itself is authorized by the storage RLS policy). We only accept
 * URLs pointing into this org's folder of our own bucket.
 */
export async function setLogo(url: string | null): Promise<ActionResult> {
  const ctx = await getAdminContext();
  if (!ctx) return fail("forbidden");

  if (url !== null) {
    const prefix = `${publicEnv.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/org-assets/${ctx.org.id}/`;
    if (!url.startsWith(prefix) || url.length > 500) return fail("invalid");
  }

  const supabase = await createClient();
  const { error } = await supabase.from("organizations").update({ logo_url: url }).eq("id", ctx.org.id);
  if (error) return fail(fromPgError(error));

  revalidatePath("/", "layout");
  return ok(undefined);
}
