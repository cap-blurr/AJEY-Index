/** Canonical origin for absolute URLs (metadata, robots, sitemap); NEXT_PUBLIC_SITE_URL overrides it for other deployments. */
export const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? "https://ajeymarkets.vercel.app";
