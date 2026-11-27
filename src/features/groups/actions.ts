"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { fail, fromPgError, ok, type ActionResult } from "@/lib/action-result";
import { getAdminContext } from "@/lib/org/context";
import { createClient } from "@/lib/supabase/server";
import { slugify } from "@/lib/slug";
import { groupSchema, type GroupInput } from "./schema";

const PATH = "/dashboard/groups";

function toRow(input: GroupInput) {
  return {
    name: input.name,
    slug: input.slug || slugify(input.name),
    description: input.description || null,
    color: input.color || null,
  };
}

export async function createGroup(input: GroupInput): Promise<ActionResult<{ id: string }>> {
  const ctx = await getAdminContext();
  if (!ctx) return fail("forbidden");
  const parsed = groupSchema.safeParse(input);
  if (!parsed.success) return fail("invalid");

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("groups")
    .insert({ org_id: ctx.org.id, ...toRow(parsed.data) })
    .select("id")
    .single();
  if (error) return fail(error.code === "23505" ? "slugTaken" : fromPgError(error));

  revalidatePath(PATH);
  return ok({ id: data.id });
}

export async function updateGroup(id: string, input: GroupInput): Promise<ActionResult> {
  const ctx = await getAdminContext();
  if (!ctx) return fail("forbidden");
  const parsed = groupSchema.safeParse(input);
  if (!z.uuid().safeParse(id).success || !parsed.success) return fail("invalid");

  const supabase = await createClient();
  const { error, count } = await supabase
    .from("groups")
    .update(toRow(parsed.data), { count: "exact" })
    .eq("id", id)
    .eq("org_id", ctx.org.id);
  if (error) return fail(error.code === "23505" ? "slugTaken" : fromPgError(error));
  if (!count) return fail("notFound");

  revalidatePath(PATH);
  return ok(undefined);
}

export async function setGroupArchived(id: string, archived: boolean): Promise<ActionResult> {
  const ctx = await getAdminContext();
  if (!ctx) return fail("forbidden");
  if (!z.uuid().safeParse(id).success) return fail("invalid");

  const supabase = await createClient();
  const { error } = await supabase
    .from("groups")
    .update({ archived_at: archived ? new Date().toISOString() : null })
    .eq("id", id)
    .eq("org_id", ctx.org.id);
  if (error) return fail(fromPgError(error));

  revalidatePath(PATH);
  return ok(undefined);
}

/** Only possible when the group has no events (they'd be orphaned); otherwise archive it. */
export async function deleteGroup(id: string): Promise<ActionResult> {
  const ctx = await getAdminContext();
  if (!ctx) return fail("forbidden");
  if (!z.uuid().safeParse(id).success) return fail("invalid");

  const supabase = await createClient();
  const { error } = await supabase.from("groups").delete().eq("id", id).eq("org_id", ctx.org.id);
  if (error) return fail(fromPgError(error)); // 23503 -> hasEvents

  revalidatePath(PATH);
  return ok(undefined);
}
