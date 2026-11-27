/**
 * Marks an existing user as Platform Owner (can create orgs, sees everything).
 * The user must have signed in at least once.
 *
 *   npm run make-platform-admin -- you@example.com
 */
import { createClient } from "@supabase/supabase-js";
import type { Database } from "../src/types/database";

const email = process.argv[2]?.trim().toLowerCase();
if (!email) throw new Error("Usage: npm run make-platform-admin -- <email>");

const db = createClient<Database>(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, {
  auth: { persistSession: false },
});

async function main() {
  const { data, error } = await db.from("profiles").update({ is_platform_admin: true }).eq("email", email).select("id");
  if (error) throw error;
  if (!data.length) {
    console.error(`No profile for ${email}. Sign in once first, then re-run.`);
    process.exit(1);
  }
  console.log(`✔ ${email} is now a platform owner.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
