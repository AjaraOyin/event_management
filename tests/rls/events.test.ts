import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { anonClient, buildWorld, iso, must, service, signIn, type Db } from "./fixtures";

/** Phase 3: event rules enforced by the database itself. */

let w: Awaited<ReturnType<typeof buildWorld>>;
let adminA: Db, modA1: Db, modA2: Db;

beforeAll(async () => {
  w = await buildWorld();
  [adminA, modA1, modA2] = await Promise.all(["admin-a", "mod-a1", "mod-a2"].map((n) => signIn(w.email(n))));
});
afterAll(async () => w?.teardown());

const draftFor = (owner: string, groupId: string, slug: string) => ({
  org_id: w.orgA.id, group_id: groupId, owner_id: owner, created_by: owner, title: "Draft event", slug: `${slug}-${w.run}`,
  registration_mode: "open" as const, timezone: "Africa/Kigali", starts_at: iso(86_400_000), ends_at: iso(90_000_000),
});

describe("approval workflow", () => {
  beforeAll(async () => {
    must(await service.from("organizations").update({ require_event_approval: true }).eq("id", w.orgA.id).select());
  });
  afterAll(async () => {
    await service.from("organizations").update({ require_event_approval: false }).eq("id", w.orgA.id);
  });

  it("a moderator can't publish directly when approval is required", async () => {
    const ev = must(await modA1.from("events").insert(draftFor(w.ids.modA1, w.chess.id, "appr")).select("id").single());
    const res = await modA1.from("events").update({ status: "published" }).eq("id", ev.id);
    expect(res.error?.message).toContain("approval_required");

    must(await modA1.from("events").update({ status: "pending_approval" }).eq("id", ev.id).select());
    must(await adminA.from("events").update({ status: "published" }).eq("id", ev.id).select());
    const after = must(await service.from("events").select("status, published_at").eq("id", ev.id).single());
    expect(after.status).toBe("published");
    expect(after.published_at).not.toBeNull();
  });

  it("creating as 'published' becomes 'pending_approval' for a moderator", async () => {
    const ev = must(await modA1.from("events").insert({ ...draftFor(w.ids.modA1, w.chess.id, "sneaky"), status: "published" }).select("status").single());
    expect(ev.status).toBe("pending_approval");
  });
});

describe("event editing rights", () => {
  it("a moderator can't edit another moderator's event", async () => {
    const res = await modA1.from("events").update({ title: "Hijacked" }).eq("id", w.eventA2.id).select();
    expect(must(res)).toHaveLength(0);
    const ev = must(await service.from("events").select("title").eq("id", w.eventA2.id).single());
    expect(ev.title).toBe("Drama workshop");
  });

  it("a cancelled event can't be brought back", async () => {
    const ev = must(await modA2.from("events").insert(draftFor(w.ids.modA2, w.drama.id, "cxl")).select("id").single());
    must(await modA2.from("events").update({ status: "cancelled" }).eq("id", ev.id).select());
    const res = await modA2.from("events").update({ status: "published" }).eq("id", ev.id);
    expect(res.error?.message).toContain("cannot_uncancel");
  });

  it("records who edited last", async () => {
    must(await modA1.from("events").update({ title: "Chess night (edited)" }).eq("id", w.eventA1.id).select());
    const ev = must(await service.from("events").select("updated_by").eq("id", w.eventA1.id).single());
    expect(ev.updated_by).toBe(w.ids.modA1);
  });
});

describe("registration questions", () => {
  it("are public for published events, hidden for drafts", async () => {
    must(await service.from("event_questions").insert([
      { event_id: w.eventA1.id, label: "T-shirt size", type: "single_choice", options: ["S", "M"], position: 0 },
      { event_id: w.draftA2.id, label: "Secret question", type: "short_text", options: [], position: 0 },
    ]).select());
    const anon = anonClient();
    expect(must(await anon.from("event_questions").select("label").eq("event_id", w.eventA1.id))).toHaveLength(1);
    expect(must(await anon.from("event_questions").select("label").eq("event_id", w.draftA2.id))).toHaveLength(0);
  });

  it("only event managers can change them", async () => {
    const res = await modA2.from("event_questions").insert({ event_id: w.eventA1.id, label: "Injected", type: "short_text", position: 1 });
    expect(res.error?.code).toBe("42501");
  });
});
