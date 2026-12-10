import { NextResponse, type NextRequest } from "next/server";

/**
 * Runs before every page request: refreshes the session and does an
 * *optimistic* redirect for protected areas. Real authorization happens in
 * the pages/actions themselves and in Postgres RLS.
 *
 * Fails open: if refreshing the session breaks (network, config), the request
 * continues and the page's own auth checks still apply, instead of the whole
 * site answering 500. The session module is loaded inside the try so even an
 * error while loading it is caught and logged.
 */
export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const needsAuth = pathname.startsWith("/dashboard") || pathname === "/me" || pathname.startsWith("/me/");

  try {
    const { updateSession } = await import("@/lib/supabase/proxy");
    const { response, userId } = await updateSession(request);

    if (needsAuth && !userId) {
      const url = request.nextUrl.clone();
      url.pathname = "/login";
      url.search = `?next=${encodeURIComponent(pathname + search)}`;
      return NextResponse.redirect(url);
    }
    return response;
  } catch (error) {
    console.error("[proxy] session refresh failed, continuing without it:", error);
    return NextResponse.next({ request });
  }
}

export const config = {
  matcher: [
    // Everything except static files, images and API cron/webhook routes
    "/((?!_next/static|_next/image|favicon.ico|api/cron|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|mp3|woff2?)$).*)",
  ],
};
