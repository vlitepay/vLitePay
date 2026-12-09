import { NextRequest, NextResponse } from "next/server";

/**
 * Host-based split for the public marketing landing:
 *   - vlitepay.com / www.vlitepay.com (port ignored):
 *       "/"          → internally rewritten to /marketing. Browser stays
 *                       on https://vlitepay.com/ (or www) — only the
 *                       internally-served page changes.
 *       "/marketing" → the landing route itself, served as-is (no
 *                       rewrite, no redirect).
 *       "/terms", "/privacy" → the two static legal pages, served as-is
 *                       on this host too (bare (marketing) layout, no app).
 *       anything else → 308 permanent redirect to
 *                       https://app.vlitepay.com<same path><same query>.
 *                       These hostnames only ever serve the landing; any
 *                       other path belongs to the real app on its own
 *                       subdomain.
 *   - app.vlitepay.com and every other host (including localhost, any
 *     preview/staging domain, and IP-based access): untouched,
 *     NextResponse.next() — "/" is still the real app, exactly as before.
 *
 * The matcher below excludes /api/*, everything under /_next/ (both
 * static assets and RSC/data requests), favicon.ico, and any path with a
 * file extension (images, fonts, etc.) — none of those are ever rewritten
 * or redirected, on any host, regardless of what runs inside this
 * function.
 */
const MARKETING_HOSTS = new Set(["vlitepay.com", "www.vlitepay.com"]);
const APP_ORIGIN = "https://app.vlitepay.com";

export function middleware(request: NextRequest) {
  const hostname = (request.headers.get("host") ?? "").split(":")[0].toLowerCase();

  if (!MARKETING_HOSTS.has(hostname)) {
    return NextResponse.next();
  }

  const { pathname, search } = request.nextUrl;

  if (pathname === "/") {
    const url = request.nextUrl.clone();
    url.pathname = "/marketing";
    return NextResponse.rewrite(url);
  }

  if (
    pathname === "/marketing" ||
    pathname === "/terms" ||
    pathname === "/privacy" ||
    pathname === "/opengraph-image" ||
    pathname === "/twitter-image"
  ) {
    return NextResponse.next();
  }

  return NextResponse.redirect(new URL(`${APP_ORIGIN}${pathname}${search}`), 308);
}

export const config = {
  matcher: ["/((?!api/|_next/|favicon\\.ico|.*\\..*$).*)"],
};
