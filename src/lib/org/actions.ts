"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getOrgContext } from "./context";
import { ACTIVE_ORG_COOKIE } from "./constants";

/** Switches the dashboard to another org the user belongs to. */
export async function switchOrg(orgId: string) {
  const id = z.uuid().safeParse(orgId);
  if (!id.success) return;
  const ctx = await getOrgContext();
  if (!ctx?.orgs.some((o) => o.id === id.data)) return; // can't switch into an org you're not in

  (await cookies()).set(ACTIVE_ORG_COOKIE, id.data, { path: "/", sameSite: "lax", maxAge: 60 * 60 * 24 * 365 });
  revalidatePath("/dashboard", "layout");
}
