import { NextResponse, type NextRequest } from "next/server";
import { buildCsp, newNonce } from "@/lib/security/csp";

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

  // A fresh nonce per request. Next.js reads it from the request's CSP header
  // and stamps it on its own scripts; the root layout passes x-nonce on.
  const nonce = newNonce();
  const csp = buildCsp({ nonce, supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL ?? "http://127.0.0.1:54321", dev: process.env.NODE_ENV === "development" });
  const forward = { "x-nonce": nonce, "Content-Security-Policy": csp };
  // The flyer image proxy sends its own, stricter policy (sandbox: an SVG logo
  // must never run script). A header set here would replace it, so skip it.
  const ownPolicy = /\/flyer\/asset$/.test(pathname);
  const withCsp = (response: NextResponse) => {
    if (!ownPolicy) response.headers.set("Content-Security-Policy", csp);
    return response;
  };

  try {
    const { updateSession } = await import("@/lib/supabase/proxy");
    const { response, userId } = await updateSession(request, forward);

    if (needsAuth && !userId) {
      const url = request.nextUrl.clone();
      url.pathname = "/login";
      url.search = `?next=${encodeURIComponent(pathname + search)}`;
      return NextResponse.redirect(url);
    }
    return withCsp(response);
  } catch (error) {
    console.error("[proxy] session refresh failed, continuing without it:", error);
    const headers = new Headers(request.headers);
    for (const [key, value] of Object.entries(forward)) headers.set(key, value);
    return withCsp(NextResponse.next({ request: { headers } }));
  }
}

export const config = {
  matcher: [
    // Everything except static files, images and API cron/webhook routes
    "/((?!_next/static|_next/image|favicon.ico|api/cron|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|mp3|woff2?)$).*)",
  ],
};
