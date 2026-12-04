import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanHost, isAdminPath, needsSession, routeAdmin } from "./admin-host.ts";

const SITE = "https://www.janmenjaya.in";
const AH = "admin.janmenjaya.in";
const r = (host: string, pathname: string, loggedIn: boolean, adminHost: string | undefined = AH, search = "") =>
  routeAdmin({ host, pathname, search, adminHost, siteOrigin: SITE, loggedIn });

test("feature off (no ADMIN_HOST): /admin is gated as before, public pages untouched", () => {
  assert.deepEqual(r("www.janmenjaya.in", "/admin", false, ""), { kind: "redirect", to: "/admin/login", noindex: false });
  assert.deepEqual(r("www.janmenjaya.in", "/admin", true, ""), { kind: "next", noindex: false });
  assert.deepEqual(r("www.janmenjaya.in", "/admin/login", true, ""), { kind: "redirect", to: "/admin", noindex: false });
  assert.deepEqual(r("www.janmenjaya.in", "/admin/login", false, ""), { kind: "next", noindex: false });
  assert.deepEqual(r("www.janmenjaya.in", "/", false, ""), { kind: "next", noindex: false });
});

test("admin host: '/' shows the dashboard when signed in, else goes to the login page", () => {
  assert.deepEqual(r(AH, "/", true), { kind: "rewrite", to: "/admin", noindex: true });
  assert.deepEqual(r(AH, "/", false), { kind: "redirect", to: "/admin/login", noindex: true });
});

test("admin host: /admin pages keep the login gate and are noindex", () => {
  assert.deepEqual(r(AH, "/admin", false), { kind: "redirect", to: "/admin/login", noindex: true });
  assert.deepEqual(r(AH, "/admin/login", false), { kind: "next", noindex: true });
  assert.deepEqual(r(AH, "/admin/login", true), { kind: "redirect", to: "/admin", noindex: true });
  assert.deepEqual(r(AH, "/admin/anything", true), { kind: "next", noindex: true });
});

test("admin host: public pages are sent to the main site, query kept", () => {
  assert.deepEqual(r(AH, "/newone", false, AH, "?v=site"), { kind: "redirect", to: "https://www.janmenjaya.in/newone?v=site", noindex: true });
  assert.deepEqual(r("ADMIN.janmenjaya.in:443", "/about", true), { kind: "redirect", to: "https://www.janmenjaya.in/about", noindex: true }, "host is case/port insensitive");
});

test("main domain (www and apex): /admin moves to the admin subdomain, query kept", () => {
  assert.deepEqual(r("www.janmenjaya.in", "/admin", true), { kind: "redirect", to: "https://admin.janmenjaya.in/admin", noindex: true });
  assert.deepEqual(r("janmenjaya.in", "/admin/login", false, AH, "?x=1"), { kind: "redirect", to: "https://admin.janmenjaya.in/admin/login?x=1", noindex: true });
  assert.deepEqual(r("www.janmenjaya.in", "/", false), { kind: "next", noindex: false }, "public pages on the main site are untouched");
});

test("localhost and Vercel previews keep /admin (development still works)", () => {
  assert.deepEqual(r("localhost:3000", "/admin", false), { kind: "redirect", to: "/admin/login", noindex: false });
  assert.deepEqual(r("my-app-git-nav-dev.vercel.app", "/admin", true), { kind: "next", noindex: false });
  assert.deepEqual(r("localhost:3000", "/", false), { kind: "next", noindex: false });
});

test("lookalike hosts are not treated as the main domain", () => {
  assert.deepEqual(r("evil-janmenjaya.in", "/admin", true), { kind: "next", noindex: false });
  assert.deepEqual(r("janmenjaya.in.evil.com", "/admin", false), { kind: "redirect", to: "/admin/login", noindex: false });
});

test("helpers: cleanHost, isAdminPath, needsSession handle junk safely", () => {
  assert.equal(cleanHost(" Admin.Janmenjaya.IN:8080 "), "admin.janmenjaya.in");
  assert.equal(cleanHost(null), "");
  assert.equal(cleanHost("bad host/with space"), "");
  assert.equal(isAdminPath("/administrator"), false, "a prefix isn't the admin");
  assert.equal(isAdminPath("/admin/x"), true);
  assert.equal(needsSession(AH, "/", AH), true);
  assert.equal(needsSession("www.janmenjaya.in", "/", AH), false, "public home never pays for a session check");
  assert.equal(needsSession("www.janmenjaya.in", "/admin", undefined), true);
});

test("a two-label admin host (no parent domain) never redirects other hosts", () => {
  assert.deepEqual(r("example.com", "/admin", true, "example.com"), { kind: "next", noindex: true });
  assert.deepEqual(r("other.com", "/admin", true, "example.com"), { kind: "next", noindex: false });
});
