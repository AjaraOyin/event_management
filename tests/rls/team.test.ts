import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildWorld, createUser, must, service, signIn, type Db } from "./fixtures";
import { randomToken, sha256 } from "@/lib/tokens";

/**
 * Phase 2: invites, group assignment and moderator removal, tested against
 * the real database with real users.
 */

let w: Awaited<ReturnType<typeof buildWorld>>;
let adminA: Db, modA1: Db, adminB: Db;
const extraUsers: string[] = [];

beforeAll(async () => {
  w = await buildWorld();
  [adminA, modA1, adminB] = await Promise.all(["admin-a", "mod-a1", "admin-b"].map((n) => signIn(w.email(n))));
});

afterAll(async () => {
  for (const id of extraUsers) await service.auth.admin.deleteUser(id);
  await w?.teardown();
});

async function makeInvite(client: Db, email: string, opts: { role?: "admin" | "moderator"; groupIds?: string[]; expiresAt?: string } = {}) {
  const token = randomToken();
  const inv = must(
    await client.from("invites").insert({
      org_id: w.orgA.id, email, role: opts.role ?? "moderator", token_hash: sha256(token), invited_by: w.ids.adminA,
      ...(opts.expiresAt ? { expires_at: opts.expiresAt } : {}),
    }).select("id").single(),
  );
  if (opts.groupIds?.length) must(await client.from("invite_groups").insert(opts.groupIds.map((g) => ({ invite_id: inv.id, group_id: g }))).select());
  return { token, id: inv.id };
}

const accept = (token: string, userId: string, email: string) =>
  service.rpc("accept_invite", { p_token_hash: sha256(token), p_user_id: userId, p_email: email });

describe("invite permissions (RLS)", () => {
  it("an admin can create invites for their org", async () => {
    const { id } = await makeInvite(adminA, `perm-ok.${w.run}@rls.example.test`);
    expect(id).toBeTruthy();
  });

  it("a moderator cannot create or read invites", async () => {
    const res = await modA1.from("invites").insert({ org_id: w.orgA.id, email: "x@rls.example.test", token_hash: sha256(randomToken()) });
    expect(res.error?.code).toBe("42501");
    expect(must(await modA1.from("invites").select("id"))).toHaveLength(0);
  });

  it("another org's admin cannot see or create invites here", async () => {
    expect(must(await adminB.from("invites").select("id").eq("org_id", w.orgA.id))).toHaveLength(0);
    const res = await adminB.from("invites").insert({ org_id: w.orgA.id, email: "y@rls.example.test", token_hash: sha256(randomToken()) });
    expect(res.error?.code).toBe("42501");
  });

  it("only one open invite per email per org", async () => {
    const email = `dup.${w.run}@rls.example.test`;
    await makeInvite(adminA, email);
    const res = await adminA.from("invites").insert({ org_id: w.orgA.id, email, token_hash: sha256(randomToken()) });
    expect(res.error?.code).toBe("23505");
  });

  it("nobody can call accept_invite directly", async () => {
    const res = await modA1.rpc("accept_invite", { p_token_hash: "x", p_user_id: w.ids.modA1, p_email: "x@x.x" });
    expect(res.error?.code).toBe("42501");
  });
});

describe("accepting invites", () => {
  it("creates the membership and group assignments, once", async () => {
    const email = `newmod.${w.run}@rls.example.test`;
    const userId = await createUser(email, "New Mod");
    extraUsers.push(userId);
    const { token } = await makeInvite(adminA, email, { groupIds: [w.chess.id, w.drama.id] });

    expect(must(await accept(token, userId, email))).toBe("ok");

    const m = must(await service.from("memberships").select("role").eq("org_id", w.orgA.id).eq("user_id", userId).single());
    expect(m.role).toBe("moderator");
    const groups = must(await service.from("group_moderators").select("group_id").eq("user_id", userId));
    expect(groups.map((g) => g.group_id).sort()).toEqual([w.chess.id, w.drama.id].sort());

    // idempotent for the same person, refused for anyone else
    expect(must(await accept(token, userId, email))).toBe("ok");
    expect(must(await accept(token, w.ids.p1, w.email("p1")))).toBe("already_accepted");
  });

  it("matches the email case-insensitively", async () => {
    const email = `case.${w.run}@rls.example.test`;
    const userId = await createUser(email, "Case");
    extraUsers.push(userId);
    const { token } = await makeInvite(adminA, email);
    expect(must(await accept(token, userId, email.toUpperCase()))).toBe("ok");
  });

  it("refuses a different email, an expired invite and a revoked one", async () => {
    const { token } = await makeInvite(adminA, `someone.${w.run}@rls.example.test`);
    expect(must(await accept(token, w.ids.p1, w.email("p1")))).toBe("email_mismatch");

    const expired = await makeInvite(adminA, `late.${w.run}@rls.example.test`, { expiresAt: new Date(Date.now() - 1000).toISOString() });
    expect(must(await accept(expired.token, w.ids.p2, `late.${w.run}@rls.example.test`))).toBe("expired");

    const revoked = await makeInvite(adminA, `gone.${w.run}@rls.example.test`);
    must(await adminA.from("invites").update({ revoked_at: new Date().toISOString() }).eq("id", revoked.id).select());
    expect(must(await accept(revoked.token, w.ids.p2, `gone.${w.run}@rls.example.test`))).toBe("revoked");

    expect(must(await accept(randomToken(), w.ids.p2, "x@x.test"))).toBe("not_found");
  });

  it("an admin invite upgrades an existing moderator, never downgrades", async () => {
    const { token } = await makeInvite(service, w.email("mod-a2"), { role: "admin" });
    expect(must(await accept(token, w.ids.modA2, w.email("mod-a2")))).toBe("ok");
    const m = must(await service.from("memberships").select("role").eq("org_id", w.orgA.id).eq("user_id", w.ids.modA2).single());
    expect(m.role).toBe("admin");
    // restore for other tests
    must(await service.from("memberships").update({ role: "moderator" }).eq("org_id", w.orgA.id).eq("user_id", w.ids.modA2).select());
  });
});

describe("group assignment guard", () => {
  it("can't assign someone who isn't staff of the group's org", async () => {
    const res = await adminA.from("group_moderators").insert({ group_id: w.chess.id, user_id: w.ids.p1 });
    expect(res.error?.message).toContain("not_org_member");
  });

  it("an admin can't assign their org's moderator to another org's group", async () => {
    const res = await adminB.from("group_moderators").insert({ group_id: w.groupB.id, user_id: w.ids.modA1 });
    expect(res.error).not.toBeNull();
  });
});

describe("removing a moderator", () => {
  it("hands their events to the new owner and removes access", async () => {
    const email = `leaving.${w.run}@rls.example.test`;
    const leaver = await createUser(email, "Leaving Mod");
    extraUsers.push(leaver);
    must(await service.from("memberships").insert({ org_id: w.orgA.id, user_id: leaver, role: "moderator" }).select());
    must(await service.from("group_moderators").insert({ group_id: w.chess.id, user_id: leaver }).select());
    const ev = must(await service.from("events").insert({
      org_id: w.orgA.id, group_id: w.chess.id, owner_id: leaver, created_by: leaver, title: "Leaver's event",
      slug: `leaver-${w.run}`, registration_mode: "open", timezone: "Africa/Kigali",
      starts_at: new Date(Date.now() + 86_400_000).toISOString(), ends_at: new Date(Date.now() + 90_000_000).toISOString(),
    }).select("id").single());

    const { error } = await service.rpc("remove_moderator", { p_org: w.orgA.id, p_user: leaver, p_new_owner: w.ids.adminA });
    expect(error).toBeNull();

    const after = must(await service.from("events").select("owner_id, created_by").eq("id", ev.id).single());
    expect(after).toEqual({ owner_id: w.ids.adminA, created_by: leaver }); // history kept
    expect(must(await service.from("memberships").select("id").eq("org_id", w.orgA.id).eq("user_id", leaver))).toHaveLength(0);
    expect(must(await service.from("group_moderators").select("group_id").eq("user_id", leaver))).toHaveLength(0);
  });
});
