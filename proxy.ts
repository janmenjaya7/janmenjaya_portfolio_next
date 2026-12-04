import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, verifySessionToken } from "./app/lib/auth";
import { needsSession, routeAdmin } from "./app/lib/admin-host";

/* Admin routing + login gate (rules and tests in app/lib/admin-host.ts).
   - Without ADMIN_HOST: /admin on any host, anyone without a valid session is sent to /admin/login.
   - With ADMIN_HOST (e.g. admin.janmenjaya.in): the subdomain serves the admin ("/" = dashboard), the main
     domain's /admin moves there, and the admin host is never indexed.
   Pages and API routes still verify the session themselves; this is the first gate, not the only one. */
export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const host = request.headers.get("host");
  const adminHost = process.env.ADMIN_HOST;
  const loggedIn = needsSession(host, pathname, adminHost)
    ? await verifySessionToken(request.cookies.get(SESSION_COOKIE)?.value)
    : false;

  const route = routeAdmin({
    host,
    pathname,
    search,
    adminHost,
    siteOrigin: process.env.SITE_URL || "https://www.janmenjaya.in",
    loggedIn,
  });

  const res =
    route.kind === "redirect"
      ? NextResponse.redirect(new URL(route.to, request.url))
      : route.kind === "rewrite"
        ? NextResponse.rewrite(new URL(route.to, request.url))
        : NextResponse.next();
  if (route.noindex) res.headers.set("X-Robots-Tag", "noindex, nofollow");
  return res;
}

export const config = {
  matcher: [
    "/admin",
    "/admin/:path*",
    // every page on an admin.* host (not APIs, build files or static files), so the subdomain can be routed
    {
      source: "/((?!api/|_next/|favicon\\.ico|icon|apple-icon|.*\\.[a-zA-Z0-9]+$).*)",
      has: [{ type: "header", key: "host", value: "admin\\..*" }],
    },
  ],
};
