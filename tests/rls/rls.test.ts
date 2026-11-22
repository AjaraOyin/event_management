import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { anonClient, buildWorld, iso, must, service, signIn, type Db } from "./fixtures";
import { managedEventsFilter, resolveManagedScope } from "@/lib/events/managed";

/**
 * Proves the permission model is enforced by Postgres itself (RLS + grants),
 * not by the UI. Each client below is a real signed-in user with a real JWT.
 */

let w: Awaited<ReturnType<typeof buildWorld>>;
let adminA: Db, modA1: Db, modA2: Db, p1: Db, p2: Db, adminB: Db;

beforeAll(async () => {
  w = await buildWorld();
  [adminA, modA1, modA2, p1, p2, adminB] = await Promise.all(
    ["admin-a", "mod-a1", "mod-a2", "p1", "p2", "admin-b"].map((n) => signIn(w.email(n))),
  );
});

afterAll(async () => {
  await w?.teardown();
});

describe("moderators", () => {
  it("cannot read another moderator's event registrations", async () => {
    const own = must(await modA1.from("registrations").select("id").eq("event_id", w.eventA1.id));
    expect(own).toHaveLength(2);

    const other = must(await modA1.from("registrations").select("id").eq("event_id", w.eventA2.id));
    expect(other).toHaveLength(0);
  });

  it("cannot see another moderator's draft event, but its owner can", async () => {
    expect(must(await modA1.from("events").select("id").eq("id", w.draftA2.id))).toHaveLength(0);
    expect(must(await modA2.from("events").select("id").eq("id", w.draftA2.id))).toHaveLength(1);
  });

  it("can create an event in their own group, and read it back", async () => {
    const res = await modA1.from("events").insert({
      org_id: w.orgA.id, group_id: w.chess.id, owner_id: w.ids.modA1, created_by: w.ids.modA1,
      title: "Blitz tournament", slug: `blitz-${w.run}`, registration_mode: "open", timezone: "Africa/Kigali",
      starts_at: iso(86_400_000), ends_at: iso(90_000_000),
    }).select("id, created_by").single();
    expect(res.error).toBeNull();
    expect(res.data?.created_by).toBe(w.ids.modA1);
  });

  it("cannot create an event in a group they don't moderate", async () => {
    const res = await modA1.from("events").insert({
      org_id: w.orgA.id, group_id: w.drama.id, owner_id: w.ids.modA1, created_by: w.ids.modA1,
      title: "Hijack", slug: `hijack-${w.run}`, registration_mode: "open", timezone: "Africa/Kigali",
      starts_at: iso(86_400_000), ends_at: iso(90_000_000),
    });
    expect(res.error?.code).toBe("42501");
  });

  it("cannot reassign ownership or history columns", async () => {
    const res = await modA1.from("events").update({ created_by: w.ids.modA2 } as never).eq("id", w.eventA1.id);
    expect(res.error?.code).toBe("42501");
  });

  it("cannot move their event to a group they don't moderate", async () => {
    const res = await modA1.from("events").update({ group_id: w.drama.id }).eq("id", w.eventA1.id);
    expect(res.error?.message).toContain("not_group_moderator");
  });

  it("cannot add moderators or co-moderators", async () => {
    const m = await modA1.from("memberships").insert({ org_id: w.orgA.id, user_id: w.ids.p1, role: "moderator" });
    expect(m.error?.code).toBe("42501");
    const c = await modA1.from("event_comoderators").insert({ event_id: w.eventA1.id, user_id: w.ids.p1 });
    expect(c.error?.code).toBe("42501");
  });

  it("cannot call service-only functions", async () => {
    const res = await modA1.rpc("create_registration", {
      p_event_id: w.eventA1.id, p_user_id: w.ids.modA1, p_name: "x", p_email: "x@example.test",
      p_answers: {}, p_locale: "en", p_needs_verification: false,
    });
    expect(res.error?.code).toBe("42501");
  });

  it("sees an event once an admin makes them co-moderator", async () => {
    must(await adminA.from("event_comoderators")
      .insert({ event_id: w.eventA2.id, user_id: w.ids.modA1, added_by: w.ids.adminA }).select());
    const regs = must(await modA1.from("registrations").select("id").eq("event_id", w.eventA2.id));
    expect(regs).toHaveLength(1);
  });
});

describe("dashboard scope (published events are public, so dashboards filter explicitly)", () => {
  const managedIds = async (client: Db, userId: string) => {
    const scope = await resolveManagedScope(client, userId, false);
    const filter = await managedEventsFilter(client, scope);
    const q = client.from("events").select("id").in("org_id", [w.orgA.id, w.orgB.id]);
    return must(await (filter ? q.or(filter) : q)).map((e) => e.id);
  };

  it("a moderator can *see* another moderator's published event (it's public)…", async () => {
    expect(must(await modA2.from("events").select("id").eq("id", w.eventA1.id))).toHaveLength(1);
  });

  it("…but their dashboard scope only contains their own events", async () => {
    const ids = await managedIds(modA2, w.ids.modA2);
    expect(ids.sort()).toEqual([w.eventA2.id, w.draftA2.id].sort());
  });

  it("admin scope contains every event in their org and none from other orgs", async () => {
    const ids = await managedIds(adminA, w.ids.adminA);
    expect(ids).toEqual(expect.arrayContaining([w.eventA1.id, w.eventA2.id, w.draftA2.id]));
    expect(ids).not.toContain(w.eventB.id);
  });
});

describe("participants", () => {
  it("can only read their own registrations", async () => {
    const mine = must(await p1.from("registrations").select("id, user_id"));
    expect(mine).toHaveLength(2);
    expect(mine.every((r) => r.user_id === w.ids.p1)).toBe(true);

    const other = must(await p2.from("registrations").select("id").eq("id", w.regs.p1A1.id));
    expect(other).toHaveLength(0);
  });

  it("cannot insert registrations directly (must go through the server)", async () => {
    const res = await p1.from("registrations").insert({
      event_id: w.eventA1.id, name: "Sneaky", email: "sneaky@example.test", status: "confirmed",
    });
    expect(res.error?.code).toBe("42501");
  });

  it("cannot promote themselves to platform admin", async () => {
    const res = await p1.from("profiles").update({ is_platform_admin: true } as never).eq("id", w.ids.p1);
    expect(res.error?.code).toBe("42501");
  });
});

describe("organizations are isolated", () => {
  it("admin of org A cannot see org B, its events or its registrations", async () => {
    expect(must(await adminA.from("organizations").select("id").eq("id", w.orgB.id))).toHaveLength(0);
    expect(must(await adminA.from("events").select("id").eq("org_id", w.orgB.id))).toHaveLength(0);
    expect(must(await adminA.from("registrations").select("id").eq("event_id", w.eventB.id))).toHaveLength(0);
    expect(must(await adminA.from("memberships").select("id").eq("org_id", w.orgB.id))).toHaveLength(0);
  });

  it("admin of org A sees all of org A, including drafts", async () => {
    const events = must(await adminA.from("events").select("id").eq("org_id", w.orgA.id));
    expect(events.map((e) => e.id)).toEqual(expect.arrayContaining([w.eventA1.id, w.eventA2.id, w.draftA2.id]));
    const regs = must(await adminA.from("registrations").select("id").in("event_id", [w.eventA1.id, w.eventA2.id]));
    expect(regs).toHaveLength(3);
  });

  it("admin of org B cannot edit org A", async () => {
    const res = await adminB.from("organizations").update({ name: "Pwned" }).eq("id", w.orgA.id).select();
    expect(must(res)).toHaveLength(0);
  });

  it("audit log is visible only to the org's admin", async () => {
    expect(must(await adminA.from("audit_log").select("id").eq("org_id", w.orgA.id)).length).toBeGreaterThan(0);
    expect(must(await modA1.from("audit_log").select("id"))).toHaveLength(0);
    expect(must(await adminB.from("audit_log").select("id").eq("org_id", w.orgA.id))).toHaveLength(0);
  });
});

describe("anonymous visitors", () => {
  it("can see published events of public orgs but no drafts and no registrations", async () => {
    const anon = anonClient();
    expect(must(await anon.from("events").select("id").eq("id", w.eventA1.id))).toHaveLength(1);
    expect(must(await anon.from("events").select("id").eq("id", w.draftA2.id))).toHaveLength(0);
    expect(must(await anon.from("events").select("id").eq("id", w.eventB.id))).toHaveLength(0); // org B is private
    expect(must(await anon.from("registrations").select("id"))).toHaveLength(0);
  });
});

describe("capacity, waitlist and check-in (database functions)", () => {
  it("waitlists when full and promotes on cancellation", async () => {
    const ev = must(await service.from("events").insert({
      org_id: w.orgA.id, group_id: w.chess.id, owner_id: w.ids.modA1, title: "Tiny room",
      slug: `tiny-${w.run}`, registration_mode: "open", timezone: "Africa/Kigali", status: "published", capacity: 1,
      starts_at: iso(3600_000), ends_at: iso(7200_000),
    }).select().single());

    const first = await w.register(ev.id, null, "First", `first.${w.run}@rls.example.test`);
    const second = await w.register(ev.id, null, "Second", `second.${w.run}@rls.example.test`);
    expect(first.status).toBe("confirmed");
    expect(second.status).toBe("waitlisted");

    const promoted = must(await service.rpc("cancel_registration", { p_registration_id: first.id }));
    expect(promoted).toBe(second.id);

    const counters = must(await service.from("events").select("confirmed_count, waitlist_count").eq("id", ev.id).single());
    expect(counters).toEqual({ confirmed_count: 1, waitlist_count: 0 });
  });

  it("rejects duplicate registrations for the same email", async () => {
    const res = await service.rpc("create_registration", {
      p_event_id: w.eventA1.id, p_user_id: w.ids.p1, p_name: "Again", p_email: w.email("p1").toUpperCase(),
      p_answers: {}, p_locale: "en", p_needs_verification: false,
    });
    expect(res.error?.code).toBe("23505");
  });

  it("checks in once, then reports already_checked_in / wrong_event", async () => {
    const call = (eventId: string) => service.rpc("perform_check_in", {
      p_event_id: eventId, p_registration_id: w.regs.p2A1.id, p_method: "manual", p_by: w.ids.modA1,
    });
    expect(must(await call(w.eventA1.id))).toBe("ok");
    expect(must(await call(w.eventA1.id))).toBe("already_checked_in");
    expect(must(await call(w.eventA2.id))).toBe("wrong_event");

    const ev = must(await service.from("events").select("checked_in_count").eq("id", w.eventA1.id).single());
    expect(ev.checked_in_count).toBe(1);
  });
});
