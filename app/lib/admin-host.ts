/* Where admin requests go when the admin panel has its own subdomain (e.g. admin.janmenjaya.in).
   Pure and import-free so it runs in the proxy and under `node --test`.

   With no admin host configured (ADMIN_HOST unset) nothing changes: /admin works on every host, as before.
   With one configured:
   - on the admin host, "/" shows the dashboard and /admin/* works as before; public pages are sent to the
     main site; every response is marked noindex
   - on the main production domain (and its other subdomains, like www), /admin/* moves to the admin host
   - other hosts (localhost, Vercel preview URLs) keep /admin, so development and previews still work
   The login gate is unchanged: no valid session → /admin/login, a valid session on the login page → /admin. */

export type AdminRoute =
  | { kind: "next" }
  | { kind: "rewrite"; to: string }
  | { kind: "redirect"; to: string };

export type AdminRouteInput = {
  host: string | null | undefined;
  pathname: string;
  search?: string;
  /** ADMIN_HOST, e.g. "admin.janmenjaya.in"; empty/undefined turns the subdomain off */
  adminHost?: string | null;
  /** where public pages live, e.g. "https://www.janmenjaya.in" */
  siteOrigin: string;
  loggedIn: boolean;
};

/** Lower-case host without port; "" for anything unusable. */
export function cleanHost(host: string | null | undefined): string {
  if (typeof host !== "string") return "";
  const h = host.trim().toLowerCase().replace(/:\d+$/, "").replace(/\.$/, "");
  return /^[a-z0-9.-]+$/.test(h) ? h : "";
}

export function isAdminPath(pathname: string): boolean {
  return pathname === "/admin" || pathname.startsWith("/admin/");
}

/** Does this request need the session checked? (Keeps crypto off ordinary public pages.) */
export function needsSession(host: string | null | undefined, pathname: string, adminHost?: string | null): boolean {
  const ah = cleanHost(adminHost);
  return isAdminPath(pathname) || (!!ah && cleanHost(host) === ah && pathname === "/");
}

function gate(pathname: string, loggedIn: boolean): AdminRoute {
  const isLogin = pathname === "/admin/login";
  if (!loggedIn && !isLogin) return { kind: "redirect", to: "/admin/login" };
  if (loggedIn && isLogin) return { kind: "redirect", to: "/admin" };
  return { kind: "next" };
}

export function routeAdmin(input: AdminRouteInput): AdminRoute & { noindex: boolean } {
  const { pathname, loggedIn } = input;
  const search = input.search ?? "";
  const ah = cleanHost(input.adminHost);
  const host = cleanHost(input.host);
  const site = input.siteOrigin.replace(/\/+$/, "");

  // feature off: exactly the old behaviour
  if (!ah) return { ...(isAdminPath(pathname) ? gate(pathname, loggedIn) : { kind: "next" as const }), noindex: false };

  if (host === ah) {
    if (pathname === "/") {
      // the subdomain's home is the dashboard (or the login page)
      return { ...(loggedIn ? { kind: "rewrite" as const, to: "/admin" } : { kind: "redirect" as const, to: "/admin/login" }), noindex: true };
    }
    if (isAdminPath(pathname)) return { ...gate(pathname, loggedIn), noindex: true };
    // the public site isn't served from the admin subdomain
    return { kind: "redirect", to: `${site}${pathname}${search}`, noindex: true };
  }

  // main production domain (apex or any other subdomain of it): the admin lives on its own host now
  const labels = ah.split(".");
  const parent = labels.length > 2 ? labels.slice(1).join(".") : "";
  const onMainDomain = !!parent && (host === parent || host.endsWith(`.${parent}`));
  if (onMainDomain && isAdminPath(pathname)) {
    return { kind: "redirect", to: `https://${ah}${pathname}${search}`, noindex: true };
  }

  // localhost, preview deployments, anything else: unchanged
  return { ...(isAdminPath(pathname) ? gate(pathname, loggedIn) : { kind: "next" as const }), noindex: false };
}
