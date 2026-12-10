import { timingSafeEqual } from "node:crypto";
import { runDailyJobs } from "@/features/cron/jobs";
import { serverEnv } from "@/lib/env.server";

// Vercel Hobby: up to 300 s per invocation. The email drain stops at 240 s.
export const maxDuration = 300;

/** Vercel Cron sends `Authorization: Bearer $CRON_SECRET`. Anyone else gets 401. */
function authorized(request: Request) {
  const header = request.headers.get("authorization") ?? "";
  const expected = Buffer.from(`Bearer ${serverEnv().CRON_SECRET}`);
  const given = Buffer.from(header);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

export async function GET(request: Request) {
  if (!authorized(request)) return new Response("Unauthorized", { status: 401 });
  const report = await runDailyJobs();
  console.info("[cron] daily", JSON.stringify(report));
  return Response.json(report, { status: report.errors.length ? 500 : 200, headers: { "Cache-Control": "no-store" } });
}
