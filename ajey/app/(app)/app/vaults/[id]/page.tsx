import type { Metadata } from "next";
import { resolveLiveVaultPreview } from "@/lib/og/vault-preview";
import VaultDetailClient from "./vault-detail-client";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const decodedId = decodeURIComponent(id || "");
  const preview = await resolveLiveVaultPreview(decodedId);

  const title = `${preview.name} ($${preview.symbol}) — AjeyMarkets`;
  const navStr =
    preview.navPerShareUsd !== null ? ` · $${preview.navPerShareUsd.toFixed(4)} NAV` : "";
  const description = `${preview.constituentCount} Solana memes (${preview.constituentSymbols.slice(0, 5).join(", ")})${navStr}. Zap SOL in 1 click on AjeyMarkets — ${preview.creatorFeeSplitLabel}.`;
  const ogImageUrl = `/api/og/vault/${encodeURIComponent(decodedId)}`;

  return {
    title,
    description,
    openGraph: {
      title,
      description,
      type: "website",
      siteName: "AjeyMarkets",
      images: [
        {
          url: ogImageUrl,
          width: 1200,
          height: 630,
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

export default async function VaultDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const focusVaultQuery = decodeURIComponent(id || "");
  return <VaultDetailClient focusVaultQuery={focusVaultQuery} />;
}
