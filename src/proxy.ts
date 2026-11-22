import { NextResponse, type NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/proxy";

/**
 * Runs before every page request: refreshes the session and does an
 * *optimistic* redirect for protected areas. Real authorization happens in
 * the pages/actions themselves and in Postgres RLS.
 */
export async function proxy(request: NextRequest) {
  const { response, userId } = await updateSession(request);

  const { pathname, search } = request.nextUrl;
  const needsAuth = pathname.startsWith("/dashboard") || pathname === "/me" || pathname.startsWith("/me/");

  if (needsAuth && !userId) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = `?next=${encodeURIComponent(pathname + search)}`;
    return NextResponse.redirect(url);
  }

  return response;
}

export const config = {
  matcher: [
    // Everything except static files, images and API cron/webhook routes
    "/((?!_next/static|_next/image|favicon.ico|api/cron|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|mp3|woff2?)$).*)",
  ],
};
