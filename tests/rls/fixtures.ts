import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database";

/**
 * Test fixtures for the RLS suite. Requires the local Supabase stack
 * (`npm run db:start`). Everything is namespaced with a run id and removed
 * in teardown, so the suite can run against a database that also holds seed data.
 */

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!;
const secretKey = process.env.SUPABASE_SECRET_KEY!;

export type Db = SupabaseClient<Database>;

export const service: Db = createClient<Database>(url, secretKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});

export function anonClient(): Db {
  return createClient<Database>(url, publishableKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

const PASSWORD = "rls-test-password-1";

export async function createUser(email: string, fullName: string) {
  const { data, error } = await service.auth.admin.createUser({
    email,
    password: PASSWORD,
    email_confirm: true,
    user_metadata: { full_name: fullName },
  });
  if (error) throw error;
  return data.user.id;
}

export async function signIn(email: string): Promise<Db> {
  const client = anonClient();
  const { error } = await client.auth.signInWithPassword({ email, password: PASSWORD });
  if (error) throw error;
  return client;
}

export function must<T>(res: { data: T; error: unknown }): NonNullable<T> {
  if (res.error) throw res.error;
  if (res.data === null || res.data === undefined) throw new Error("no data");
  return res.data as NonNullable<T>;
}

const hour = 3600_000;
export const iso = (offsetMs: number) => new Date(Date.now() + offsetMs).toISOString();

/** Builds two orgs with staff, groups, events and registrations. */
export async function buildWorld() {
  const run = Math.random().toString(36).slice(2, 8);
  const email = (name: string) => `${name}.${run}@rls.example.test`;

  const ids = {
    adminA: await createUser(email("admin-a"), "Admin A"),
    modA1: await createUser(email("mod-a1"), "Mod A1"),
    modA2: await createUser(email("mod-a2"), "Mod A2"),
    p1: await createUser(email("p1"), "Participant One"),
    p2: await createUser(email("p2"), "Participant Two"),
    adminB: await createUser(email("admin-b"), "Admin B"),
  };

  const orgA = must(
    await service.from("organizations")
      .insert({ name: `Org A ${run}`, slug: `org-a-${run}` })
      .select().single(),
  );
  const orgB = must(
    await service.from("organizations")
      .insert({ name: `Org B ${run}`, slug: `org-b-${run}`, is_public: false })
      .select().single(),
  );

  must(
    await service.from("memberships").insert([
      { org_id: orgA.id, user_id: ids.adminA, role: "admin" },
      { org_id: orgA.id, user_id: ids.modA1, role: "moderator" },
      { org_id: orgA.id, user_id: ids.modA2, role: "moderator" },
      { org_id: orgB.id, user_id: ids.adminB, role: "admin" },
    ]).select(),
  );

  const [chess, drama] = must(
    await service.from("groups").insert([
      { org_id: orgA.id, name: "Chess Club", slug: "chess" },
      { org_id: orgA.id, name: "Drama Club", slug: "drama" },
    ]).select(),
  );
  const groupB = must(
    await service.from("groups").insert({ org_id: orgB.id, name: "B Club", slug: "b-club" }).select().single(),
  );

  must(
    await service.from("group_moderators").insert([
      { group_id: chess.id, user_id: ids.modA1 },
      { group_id: drama.id, user_id: ids.modA2 },
    ]).select(),
  );

  const baseEvent = {
    starts_at: iso(-0.25 * hour), // started 15 min ago, so check-in is active
    ends_at: iso(2 * hour),
    timezone: "Africa/Kigali",
    registration_mode: "open" as const,
    status: "published" as const,
  };

  const [eventA1, eventA2, draftA2] = must(
    await service.from("events").insert([
      { ...baseEvent, org_id: orgA.id, group_id: chess.id, owner_id: ids.modA1, created_by: ids.modA1,
        title: "Chess night", slug: `chess-night-${run}` },
      { ...baseEvent, org_id: orgA.id, group_id: drama.id, owner_id: ids.modA2, created_by: ids.modA2,
        title: "Drama workshop", slug: `drama-workshop-${run}` },
      { ...baseEvent, org_id: orgA.id, group_id: drama.id, owner_id: ids.modA2, created_by: ids.modA2,
        title: "Secret draft", slug: `secret-draft-${run}`, status: "draft" as const },
    ]).select(),
  );
  const eventB = must(
    await service.from("events").insert({
      ...baseEvent, org_id: orgB.id, group_id: groupB.id, owner_id: ids.adminB, created_by: ids.adminB,
      title: "Org B event", slug: `org-b-event-${run}`,
    }).select().single(),
  );

  const register = async (eventId: string, userId: string | null, name: string, mail: string) =>
    must(
      await service.rpc("create_registration", {
        p_event_id: eventId, p_user_id: userId as string, p_name: name, p_email: mail,
        p_answers: {}, p_locale: "en", p_needs_verification: false,
      }),
    );

  const regs = {
    p1A1: await register(eventA1.id, ids.p1, "Participant One", email("p1")),
    p2A1: await register(eventA1.id, ids.p2, "Participant Two", email("p2")),
    p1A2: await register(eventA2.id, ids.p1, "Participant One", email("p1")),
    guestB: await register(eventB.id, null, "Guest B", email("guest-b")),
  };

  async function teardown() {
    // fail loudly: a silent teardown error once hid a real cascade bug
    const del = await service.from("organizations").delete().in("id", [orgA.id, orgB.id]);
    if (del.error) throw del.error;
    for (const id of Object.values(ids)) {
      const { error } = await service.auth.admin.deleteUser(id);
      if (error) throw error;
    }
  }

  return { run, email, ids, orgA, orgB, chess, drama, groupB, eventA1, eventA2, draftA2, eventB, regs, register, teardown };
}
