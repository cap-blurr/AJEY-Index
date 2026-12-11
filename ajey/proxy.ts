import { NextResponse, type NextRequest } from "next/server";

const APP_SUBPATHS = new Set([
  "/discover",
  "/create",
  "/vaults",
  "/leaderboards",
  "/security",
  "/sandbox",
]);

/**
 * Next.js 16 host-aware proxy:
 * 1. Redirects legacy `/app?vault=<id>` deep-links to `/app/vaults/<id>`.
 * 2. When served from an `app.` custom subdomain (e.g. `app.ajeymarkets.com`) or `app-`
 *    Vercel alias (`app-ajeymarkets.vercel.app`), maps root `/` and `/vaults`, `/create`, etc.
 *    directly onto `/app/*` with clean browser URLs.
 */
export function proxy(request: NextRequest) {
  const url = request.nextUrl;
  const pathname = url.pathname;
  const host = (request.headers.get("host") ?? "").toLowerCase();

  // Backward-compatible redirect: /app?vault=CATCBL -> /app/vaults/CATCBL
  if (pathname === "/app" || pathname === "/app/") {
    const vault = url.searchParams.get("vault")?.trim();
    if (vault) {
      const target = url.clone();
      target.pathname = `/app/vaults/${encodeURIComponent(vault)}`;
      target.searchParams.delete("vault");
      return NextResponse.redirect(target);
    }
  }

  const isAppHost = host.startsWith("app.") || host.startsWith("app-");
  if (!isAppHost) {
    return NextResponse.next();
  }

  // On app.* / app-* hosts, rewrite root and app subpaths to /app/*
  if (pathname === "/") {
    const vault = url.searchParams.get("vault")?.trim();
    const rewriteUrl = url.clone();
    rewriteUrl.pathname = vault
      ? `/app/vaults/${encodeURIComponent(vault)}`
      : "/app/discover";
    rewriteUrl.searchParams.delete("vault");
    return NextResponse.rewrite(rewriteUrl);
  }

  const firstSeg = "/" + (pathname.split("/")[1] ?? "");
  if (APP_SUBPATHS.has(firstSeg)) {
    const rewriteUrl = url.clone();
    rewriteUrl.pathname = `/app${pathname}`;
    return NextResponse.rewrite(rewriteUrl);
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    "/((?!api|_next/static|_next/image|landing|favicon\\.svg|actions\\.json|robots\\.txt|sitemap\\.xml|opengraph-image|twitter-image).*)",
  ],
};
