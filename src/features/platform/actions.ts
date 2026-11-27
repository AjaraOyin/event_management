"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { fail, fromPgError, ok, type ActionResult } from "@/lib/action-result";
import { getCurrentUser } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { SLUG_RE } from "@/lib/slug";
import { createAndSend } from "@/features/team/invite-service";

const createOrgSchema = z.object({
  name: z.string().trim().min(2).max(120),
  slug: z.string().trim().toLowerCase().max(60).regex(SLUG_RE),
  timezone: z.string().min(1),
  default_locale: z.enum(["en", "fr"]),
  firstAdminEmail: z.email().transform((e) => e.trim().toLowerCase()).optional().or(z.literal("")),
});

export type CreateOrgInput = z.input<typeof createOrgSchema>;

/** Platform owner only: create an organization and invite its first admin. */
export async function createOrganization(
  input: CreateOrgInput,
): Promise<ActionResult<{ slug: string; inviteStatus: string | null }>> {
  const user = await getCurrentUser();
  if (!user?.isPlatformAdmin) return fail("forbidden");
  const parsed = createOrgSchema.safeParse(input);
  if (!parsed.success) return fail("invalid");

  const { firstAdminEmail, ...orgFields } = parsed.data;
  const supabase = await createClient(); // RLS: only platform admins may insert orgs
  const { data: org, error } = await supabase
    .from("organizations")
    .insert(orgFields)
    .select("id, name, slug, primary_color, logo_url")
    .single();
  if (error) return fail(error.code === "23505" ? "slugTaken" : fromPgError(error));

  let inviteStatus: string | null = null;
  if (firstAdminEmail) {
    inviteStatus = await createAndSend(
      { user, org },
      { email: firstAdminEmail, name: null, role: "admin", groupIds: [], locale: parsed.data.default_locale },
    );
  }

  revalidatePath("/dashboard", "layout");
  return ok({ slug: org.slug, inviteStatus });
}
