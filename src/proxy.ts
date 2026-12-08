import { NextResponse, type NextRequest } from "next/server";
import { AUTH_COOKIE, adminPassword, sessionToken, timingSafeEqual } from "@/lib/auth";

/**
 * Public: /go/* (tracked redirects), /p/* (landing pages), /login, /api/health.
 * Everything else is the admin app:
 *  - ADMIN_PASSWORD set   -> requires the login cookie.
 *  - ADMIN_PASSWORD unset -> only reachable from this computer (localhost).
 */
const PUBLIC_PREFIXES = ["/go/", "/p/", "/login", "/api/auth", "/api/health"];

const LOOPBACK = new Set(["127.0.0.1", "::1", "::ffff:127.0.0.1", "localhost"]);

function isLocal(req: NextRequest): boolean {
  // Tunnels (Cloudflare) and reverse proxies forward the visitor's address: treat as remote.
  if (req.headers.get("cf-connecting-ip") || req.headers.get("x-real-ip")) return false;
  const host = (req.headers.get("host") || "").replace(/:\d+$/, "");
  if (!(host === "localhost" || host === "127.0.0.1" || host === "[::1]")) return false;
  // Next itself sets x-forwarded-for to the socket address; every hop must be loopback.
  const fwd = (req.headers.get("x-forwarded-for") || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  return fwd.every((ip) => LOOPBACK.has(ip));
}

export async function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;
  if (PUBLIC_PREFIXES.some((p) => pathname.startsWith(p))) return NextResponse.next();

  const password = adminPassword();
  if (!password) {
    if (isLocal(req)) return NextResponse.next();
    return new NextResponse("Admin is only available on this computer. Set ADMIN_PASSWORD to allow remote login.", {
      status: 403,
    });
  }

  const cookie = req.cookies.get(AUTH_COOKIE)?.value || "";
  if (cookie && timingSafeEqual(cookie, await sessionToken(password))) return NextResponse.next();

  if (pathname.startsWith("/api/")) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const url = req.nextUrl.clone();
  url.pathname = "/login";
  url.search = `?next=${encodeURIComponent(pathname)}`;
  return NextResponse.redirect(url);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
