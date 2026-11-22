/**
 * Demo data: 1 org ("Demo University"), 4 clubs, 1 admin, 3 moderators,
 * 15 events across past / ongoing / upcoming, ~200 registrations,
 * check-ins and feedback for past events.
 *
 *   npm run seed
 *
 * Re-runnable: deletes the previous demo org and demo users first.
 * All emails use @demo.example.test, a reserved domain the mailer refuses to
 * send to, so seeding can never burn the email quota.
 * Locally, sign in as any demo user via magic link and read it in Mailpit.
 */
import { createClient } from "@supabase/supabase-js";
import { TZDate } from "@date-fns/tz";
import type { Database } from "../src/types/database";

type EventInsert = Database["public"]["Tables"]["events"]["Insert"];
type RegInsert = Database["public"]["Tables"]["registrations"]["Insert"];

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SECRET_KEY;
if (!url || !key) throw new Error("Missing NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SECRET_KEY (run with --env-file=.env.local)");
if (!/127\.0\.0\.1|localhost/.test(url) && !process.argv.includes("--allow-remote")) {
  throw new Error(`Refusing to seed a non-local database (${url}). Pass --allow-remote if you really mean it.`);
}

const db = createClient<Database>(url, key, { auth: { persistSession: false, autoRefreshToken: false } });

const DOMAIN = "demo.example.test";
const ORG_SLUG = "demo-university";
const TZ = "Africa/Kigali";

// Deterministic randomness so every seed run looks the same
let s = 42;
const rand = () => ((s = (s * 1664525 + 1013904223) % 4294967296) / 4294967296);
const pick = <T,>(arr: readonly T[]) => arr[Math.floor(rand() * arr.length)];
const int = (min: number, max: number) => min + Math.floor(rand() * (max - min + 1));
const slugify = (t: string) =>
  t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

function must<T>(res: { data: T; error: { message: string } | null }, what: string): NonNullable<T> {
  if (res.error) throw new Error(`${what}: ${res.error.message}`);
  return res.data as NonNullable<T>;
}

/** A local Kigali wall-clock time `days` from today, as UTC ISO. */
function at(days: number, hour: number, minute = 0) {
  const now = new TZDate(new Date(), TZ);
  return new TZDate(now.getFullYear(), now.getMonth(), now.getDate() + days, hour, minute, 0, TZ).toISOString();
}

const FIRST = ["Aline", "Jean", "Grace", "Eric", "Diane", "Patrick", "Ange", "Olivier", "Claudine", "Kevin", "Esther", "Yves",
  "Fatou", "Moussa", "Amara", "Chidi", "Ngozi", "Kwame", "Abena", "Thabo", "Lindiwe", "Samuel", "Ruth", "David", "Sarah",
  "Emmanuel", "Joy", "Brian", "Mercy", "Ibrahim"] as const;
const LAST = ["Mukamana", "Habimana", "Uwimana", "Niyonzima", "Ishimwe", "Mugisha", "Diallo", "Traoré", "Okafor", "Mensah",
  "Ndlovu", "Kamau", "Otieno", "Nkurunziza", "Byiringiro", "Iradukunda", "Mutesi", "Ndayisaba"] as const;

async function cleanup() {
  const { data: org } = await db.from("organizations").select("id").eq("slug", ORG_SLUG).maybeSingle();
  if (org) must(await db.from("organizations").delete().eq("id", org.id), "delete org");

  for (let page = 1; ; page++) {
    const { data, error } = await db.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw error;
    const demo = data.users.filter((u) => u.email?.endsWith(`@${DOMAIN}`));
    for (const u of demo) await db.auth.admin.deleteUser(u.id);
    if (data.users.length < 200) break;
  }
}

async function user(local: string, fullName: string) {
  const { data, error } = await db.auth.admin.createUser({
    email: `${local}@${DOMAIN}`,
    email_confirm: true,
    user_metadata: { full_name: fullName },
  });
  if (error) throw new Error(`create user ${local}: ${error.message}`);
  return { id: data.user.id, email: data.user.email!, name: fullName };
}

async function main() {
  console.log("Cleaning previous demo data…");
  await cleanup();

  console.log("Creating organization, staff and clubs…");
  const org = must(
    await db.from("organizations").insert({
      name: "Demo University",
      slug: ORG_SLUG,
      primary_color: "#4F46E5",
      timezone: TZ,
      default_locale: "en",
      default_registration_mode: "members_only",
      allowed_email_domains: [DOMAIN],
    }).select().single(),
    "org",
  );

  const admin = await user("admin", "Amina Uwase");
  const mods = [
    await user("robotics.president", "Jean-Paul Habimana"),
    await user("debate.president", "Claire Mukamana"),
    await user("startup.president", "Kofi Mensah"),
  ];
  must(await db.from("memberships").insert([
    { org_id: org.id, user_id: admin.id, role: "admin" },
    ...mods.map((m) => ({ org_id: org.id, user_id: m.id, role: "moderator" as const })),
  ]), "memberships");

  const groups = must(
    await db.from("groups").insert([
      { org_id: org.id, name: "Robotics Club", slug: "robotics", color: "#0EA5E9", description: "Build, code and compete." },
      { org_id: org.id, name: "Debate Society", slug: "debate", color: "#F97316", description: "Sharpen your arguments." },
      { org_id: org.id, name: "Music Club", slug: "music", color: "#EC4899", description: "Jam sessions and concerts." },
      { org_id: org.id, name: "Entrepreneurship Club", slug: "entrepreneurship", color: "#22C55E", description: "From idea to startup." },
    ]).select(),
    "groups",
  );
  const g = Object.fromEntries(groups.map((x) => [x.slug, x])) as Record<string, (typeof groups)[number]>;

  must(await db.from("group_moderators").insert([
    { group_id: g.robotics.id, user_id: mods[0].id },
    { group_id: g.debate.id, user_id: mods[1].id },
    { group_id: g.music.id, user_id: mods[1].id }, // one moderator, two clubs
    { group_id: g.entrepreneurship.id, user_id: mods[2].id },
  ]), "group moderators");

  console.log("Creating participants…");
  const participants: Awaited<ReturnType<typeof user>>[] = [];
  for (let i = 1; i <= 40; i++) {
    participants.push(await user(`student${String(i).padStart(2, "0")}`, `${pick(FIRST)} ${pick(LAST)}`));
  }

  console.log("Creating events…");
  type Spec = {
    title: string; group: string; owner: number | "admin"; day: number; start: [number, number]; hours: number;
    status?: EventInsert["status"]; capacity?: number; mode?: EventInsert["registration_mode"];
    loc?: EventInsert["location_type"]; venue?: string; tags: string[]; category: string; regs: number;
  };
  const specs: Spec[] = [
    // past
    { title: "Intro to Arduino Workshop", group: "robotics", owner: 0, day: -40, start: [14, 0], hours: 3, capacity: 30, venue: "Lab B204", tags: ["hardware", "beginner"], category: "Workshop", regs: 28 },
    { title: "Inter-University Debate Finals", group: "debate", owner: 1, day: -30, start: [16, 0], hours: 3, venue: "Main Auditorium", tags: ["competition"], category: "Competition", regs: 25 },
    { title: "Acoustic Night", group: "music", owner: 1, day: -21, start: [18, 30], hours: 2.5, venue: "Student Lounge", tags: ["concert", "social"], category: "Social", regs: 22, mode: "open" },
    { title: "Pitch Practice: Seed Round", group: "entrepreneurship", owner: 2, day: -14, start: [17, 0], hours: 2, capacity: 20, venue: "Innovation Hub", tags: ["pitching"], category: "Workshop", regs: 20 },
    { title: "Robot Sumo Tournament", group: "robotics", owner: 0, day: -7, start: [13, 0], hours: 4, venue: "Sports Hall", tags: ["competition", "hardware"], category: "Competition", regs: 18 },
    { title: "Founders Fireside Chat", group: "entrepreneurship", owner: "admin", day: -3, start: [18, 0], hours: 1.5, loc: "hybrid", venue: "Room A101", tags: ["talk"], category: "Talk", regs: 15, mode: "email_verified" },
    // ongoing (today, around now)
    { title: "Open Lab: Drones", group: "robotics", owner: 0, day: 0, start: [new Date().getUTCHours() + 2 - 1, 0], hours: 4, venue: "Lab B204", tags: ["hardware"], category: "Workshop", regs: 12 },
    { title: "Public Speaking Clinic", group: "debate", owner: 1, day: 0, start: [new Date().getUTCHours() + 2 - 1, 30], hours: 3, loc: "online", tags: ["skills"], category: "Workshop", regs: 10, mode: "open" },
    // upcoming
    { title: "Python for Robotics", group: "robotics", owner: 0, day: 2, start: [15, 0], hours: 2, capacity: 25, venue: "Lab B204", tags: ["coding", "beginner"], category: "Workshop", regs: 25 },
    { title: "Debate Training: Rebuttals", group: "debate", owner: 1, day: 5, start: [17, 0], hours: 2, venue: "Room C12", tags: ["skills"], category: "Workshop", regs: 9 },
    { title: "Winter Concert", group: "music", owner: 1, day: 9, start: [19, 0], hours: 3, capacity: 150, venue: "Main Auditorium", tags: ["concert"], category: "Performance", regs: 14, mode: "open" },
    { title: "Startup Weekend Kigali", group: "entrepreneurship", owner: 2, day: 14, start: [9, 0], hours: 32, capacity: 60, loc: "hybrid", venue: "Innovation Hub", tags: ["hackathon", "pitching"], category: "Hackathon", regs: 8, mode: "email_verified" },
    { title: "AI & Society Panel", group: "debate", owner: "admin", day: 20, start: [16, 0], hours: 2, loc: "online", tags: ["talk", "ai"], category: "Talk", regs: 4 },
    { title: "Songwriting Circle", group: "music", owner: 1, day: 25, start: [18, 0], hours: 2, venue: "Music Room", tags: ["social"], category: "Social", regs: 0, status: "draft" },
    { title: "Hardware Hack Night", group: "robotics", owner: 0, day: 11, start: [18, 0], hours: 4, venue: "Lab B204", tags: ["hardware"], category: "Hackathon", regs: 6, status: "cancelled" },
  ];

  const events: { row: Database["public"]["Tables"]["events"]["Row"]; spec: Spec }[] = [];
  for (const spec of specs) {
    const owner = spec.owner === "admin" ? admin : mods[spec.owner];
    const startsAt = at(spec.day, spec.start[0], spec.start[1]);
    const endsAt = new Date(new Date(startsAt).getTime() + spec.hours * 3600_000).toISOString();
    const loc = spec.loc ?? "in_person";
    const row = must(
      await db.from("events").insert({
        org_id: org.id,
        group_id: g[spec.group].id,
        owner_id: owner.id,
        created_by: owner.id,
        updated_by: owner.id,
        title: spec.title,
        slug: `${slugify(spec.title)}-${Math.floor(rand() * 36 ** 4).toString(36).padStart(4, "0")}`,
        description_html: `<p>${spec.title} is organized by the ${g[spec.group].name}. Everyone is welcome. Bring a friend!</p>`,
        category: spec.category,
        tags: spec.tags,
        starts_at: startsAt,
        ends_at: endsAt,
        timezone: TZ,
        location_type: loc,
        venue: loc === "online" ? null : spec.venue ?? null,
        address: loc === "online" ? null : "Demo University Campus, Kigali",
        online_url: loc === "in_person" ? null : "https://meet.example.test/demo",
        capacity: spec.capacity ?? null,
        registration_mode: spec.mode ?? "members_only",
        checkin_method: loc === "online" ? "venue" : "ticket",
        contact_name: owner.name,
        contact_email: owner.email,
        status: spec.status === "cancelled" || spec.status === "draft" ? spec.status : spec.day < -1 ? "completed" : "published",
        cancel_reason: spec.status === "cancelled" ? "Lab unavailable that week." : null,
      }).select().single(),
      `event ${spec.title}`,
    );
    events.push({ row, spec });
  }

  console.log("Creating registrations, check-ins and feedback…");
  let regCount = 0, checkinCount = 0, feedbackCount = 0;
  for (const { row, spec } of events) {
    if (spec.regs === 0) continue;
    const shuffled = [...participants].sort(() => rand() - 0.5);
    const regs: RegInsert[] = [];
    for (let i = 0; i < spec.regs; i++) {
      const p = shuffled[i % shuffled.length];
      const isGuest = i >= shuffled.length || (row.registration_mode !== "members_only" && rand() < 0.4);
      const guestName = `${pick(FIRST)} ${pick(LAST)}`;
      const email = isGuest ? `guest.${slugify(guestName)}.${i}.${row.slug.slice(-4)}@${DOMAIN}` : p.email;
      const full = row.capacity !== null && i >= row.capacity;
      regs.push({
        event_id: row.id,
        user_id: isGuest ? null : p.id,
        name: isGuest ? guestName : p.name,
        email,
        status: spec.status === "cancelled" ? "cancelled" : full ? "waitlisted" : "confirmed",
        locale: rand() < 0.3 ? "fr" : "en",
        verified_at: new Date(new Date(row.starts_at).getTime() - int(1, 14) * 86_400_000).toISOString(),
        waitlisted_at: full ? new Date().toISOString() : null,
        cancelled_at: spec.status === "cancelled" ? new Date().toISOString() : null,
        created_at: new Date(new Date(row.starts_at).getTime() - int(1, 14) * 86_400_000).toISOString(),
        answers: {},
      });
    }
    // capacity waitlist demo: add 3 extra people on a full upcoming event
    if (row.capacity !== null && spec.regs >= row.capacity && spec.day > 0) {
      for (let k = 0; k < 3; k++) {
        const n = `${pick(FIRST)} ${pick(LAST)}`;
        regs.push({ event_id: row.id, name: n, email: `wait.${slugify(n)}.${k}.${row.slug.slice(-4)}@${DOMAIN}`,
          user_id: null, status: "waitlisted", locale: "en", waitlisted_at: new Date().toISOString(),
          verified_at: new Date().toISOString(), cancelled_at: null, created_at: new Date().toISOString(), answers: {} });
      }
    }
    const inserted = must(await db.from("registrations").insert(regs).select("id, status"), `registrations ${spec.title}`);
    regCount += inserted.length;

    const isPast = new Date(row.ends_at) < new Date();
    const isOngoing = !isPast && new Date(row.starts_at) < new Date();
    if ((isPast || isOngoing) && spec.status !== "cancelled") {
      const confirmed = inserted.filter((r) => r.status === "confirmed");
      const rate = isPast ? 0.6 + rand() * 0.3 : 0.4;
      const attended = confirmed.filter(() => rand() < rate);
      if (attended.length) {
        must(await db.from("check_ins").insert(attended.map((r, idx) => ({
          event_id: row.id,
          registration_id: r.id,
          method: pick(["ticket", "ticket", "ticket", "venue", "manual"] as const),
          checked_in_by: row.owner_id,
          checked_in_at: new Date(new Date(row.starts_at).getTime() + (idx % 20 - 8) * 60_000 * 2).toISOString(),
        }))), `check-ins ${spec.title}`);
        checkinCount += attended.length;
      }
      if (isPast) {
        const reviewers = attended.filter(() => rand() < 0.5);
        const comments = ["Loved it!", "Very well organized.", "Could be a bit shorter.", "Great speakers.", "Très utile, merci !", null, null];
        if (reviewers.length) {
          must(await db.from("feedback").insert(reviewers.map((r) => ({
            event_id: row.id, registration_id: r.id, rating: pick([3, 4, 4, 5, 5, 5]), comment: pick(comments),
          }))), `feedback ${spec.title}`);
          feedbackCount += reviewers.length;
        }
      }
    }
  }

  console.log(`\n✔ Seeded "${org.name}" (/o/${org.slug})`);
  console.log(`  ${groups.length} clubs · ${events.length} events · ${regCount} registrations · ${checkinCount} check-ins · ${feedbackCount} feedback`);
  console.log(`\n  Sign in (magic link → Mailpit at http://127.0.0.1:54324):`);
  console.log(`    admin       admin@${DOMAIN}`);
  console.log(`    moderators  robotics.president@${DOMAIN}, debate.president@${DOMAIN} (2 clubs), startup.president@${DOMAIN}`);
  console.log(`    participant student01@${DOMAIN} … student40@${DOMAIN}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
