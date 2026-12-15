import type { Metadata } from "next";
import { headers } from "next/headers";
import { resolveLiveVaultPreview } from "@/lib/og/vault-preview";
import { siteUrl } from "@/lib/site";
import VaultDetailClient from "../../app/vaults/[id]/vault-detail-client";

async function resolveRequestOrigin(): Promise<string> {
  try {
    const hdrs = await headers();
    const host = hdrs.get("x-forwarded-host") ?? hdrs.get("host");
    const proto = hdrs.get("x-forwarded-proto") ?? "https";
    if (host) return `${proto}://${host}`;
  } catch {
    // static fallback
  }
  return siteUrl;
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const decodedId = decodeURIComponent(id || "");
  const [preview, origin] = await Promise.all([
    resolveLiveVaultPreview(decodedId),
    resolveRequestOrigin(),
  ]);

  const title = `Zap SOL into ${preview.name} ($${preview.symbol}) — AjeyMarkets`;
  const navStr =
    preview.navPerShareUsd !== null ? ` · $${preview.navPerShareUsd.toFixed(4)} NAV` : "";
  const description = `Trade ${preview.constituentCount} Solana memes (${preview.constituentSymbols.slice(0, 5).join(", ")})${navStr} in 1 click — Buy with SOL, sell back to SOL anytime.`;
  const ogImageUrl = `${origin}/og/vault/${encodeURIComponent(decodedId)}`;

  return {
    title,
    description,
    openGraph: {
      title,
      description,
      url: `${origin}/zap/${encodeURIComponent(decodedId)}`,
      type: "website",
      siteName: "AjeyMarkets",
      images: [
        {
          url: ogImageUrl,
          width: 1200,
          height: 630,
          type: "image/png",
          alt: `${preview.name} ($${preview.symbol}) on AjeyMarkets`,
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [ogImageUrl],
    },
  };
}

export default async function DirectZapVaultPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const focusVaultQuery = decodeURIComponent(id || "");
  return <VaultDetailClient focusVaultQuery={focusVaultQuery} />;
}
