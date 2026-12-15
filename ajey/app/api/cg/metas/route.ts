import { NextRequest, NextResponse } from "next/server";
import { requestGuard } from "@/lib/server/http";
import { isCoinGeckoConfigured, type ApiTrace } from "@/lib/coingecko/client";
import { fetchCategoryPools, fetchOnchainCategories } from "@/lib/coingecko/endpoints";
import {
  computeMetaHeatScore,
  extractDiscoveryTokensFromPoolPayload,
} from "@/lib/coingecko/discovery";

export const maxDuration = 25;

// Exclude generic infrastructure categories that aren't actionable meme/theme narratives.
const NON_MEME_INFRA_IDS = new Set([
  "stablecoins",
  "wrapped-tokens",
  "bridged-tokens",
  "liquid-staking-tokens",
  "centralized-exchange-token-cex",
]);

export async function GET(req: NextRequest) {
  const blocked = requestGuard(req, 40);
  if (blocked) return blocked;

  if (!isCoinGeckoConfigured()) {
    return NextResponse.json(
      {
        configured: false,
        error: "COINGECKO_API_KEY is not configured on the server.",
      },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }

  const sortParam = req.nextUrl.searchParams.get("sort") ?? "heat";
  const traces: ApiTrace[] = [];

  try {
    const [surgingRes, volumeRes] = await Promise.all([
      fetchOnchainCategories("h6_volume_percentage_desc", 1),
      fetchOnchainCategories("h24_volume_usd_desc", 1),
    ]);
    traces.push(surgingRes.trace, volumeRes.trace);

    const byId = new Map<string, (typeof surgingRes.categories)[number]>();
    for (const row of [...volumeRes.categories, ...surgingRes.categories]) {
      if (NON_MEME_INFRA_IDS.has(row.id)) continue;
      if (row.reserveUsd < 25_000) continue;
      if (!byId.has(row.id)) {
        byId.set(row.id, row);
      }
    }

    const scored = [...byId.values()].map((row) => computeMetaHeatScore(row));

    if (sortParam === "volume") {
      scored.sort((a, b) => b.h24VolumeUsd - a.h24VolumeUsd);
    } else if (sortParam === "surge") {
      scored.sort((a, b) => b.h6VolChangePct - a.h6VolChangePct);
    } else {
      scored.sort((a, b) => b.heatScore - a.heatScore || b.h24VolumeUsd - a.h24VolumeUsd);
    }

    const candidateList = scored.slice(0, 16);

    // Enrich top 16 candidate narratives with their composing Solana memes + live 24h value change,
    // and filter out EVM-only narratives (0 Solana pools) so every card is genuinely Solana-native.
    const enrichedMap = new Map<
      string,
      {
        avgPriceChange24hPct: number | null;
        topTokens: Array<{
          mint: string;
          symbol: string;
          imageUrl: string | null;
          priceChange24hPct: number | null;
        }>;
      }
    >();

    let cursor = 0;
    const workerCount = Math.min(5, candidateList.length);
    await Promise.all(
      Array.from({ length: workerCount }, async () => {
        while (cursor < candidateList.length) {
          const meta = candidateList[cursor++];
          try {
            const catPools = await fetchCategoryPools(meta.id, {
              page: 1,
              sort: "h24_volume_usd_desc",
            });
            traces.push(catPools.trace);
            const extracted = extractDiscoveryTokensFromPoolPayload(catPools.data)
              .filter((t) => t.liquidityUsd >= 5_000)
              .sort((a, b) => b.volume24hUsd - a.volume24hUsd)
              .slice(0, 8);

            const changes = extracted
              .map((t) => t.priceChange24hPct)
              .filter((v): v is number => v !== null && Number.isFinite(v));
            const avgChg =
              changes.length > 0
                ? Number((changes.reduce((s, v) => s + v, 0) / changes.length).toFixed(2))
                : null;

            enrichedMap.set(meta.id, {
              avgPriceChange24hPct: avgChg,
              topTokens: extracted.map((t) => ({
                mint: t.mint,
                symbol: t.symbol,
                imageUrl: t.imageUrl,
                priceChange24hPct: t.priceChange24hPct,
              })),
            });
          } catch {
            // Non-fatal: skip failed category enrichment.
          }
        }
      }),
    );

    const allEnriched = candidateList.map((m) => {
      const extra = enrichedMap.get(m.id);
      return {
        ...m,
        avgPriceChange24hPct: extra?.avgPriceChange24hPct ?? null,
        topTokens: extra?.topTokens ?? [],
      };
    });

    const solanaOnly = allEnriched.filter((m) => m.topTokens.length > 0);
    const metasWithTokens = (solanaOnly.length >= 4 ? solanaOnly : allEnriched).slice(0, 10);

    return NextResponse.json(
      {
        configured: true,
        computedBy: "AjeyMarkets",
        attribution: {
          coingecko: {
            text: "Data provided by CoinGecko",
            url: "https://www.coingecko.com/en/api?utm_source=ajeymarkets&utm_medium=referral",
          },
          geckoterminal: {
            text: "On-chain data provided by GeckoTerminal",
            url: "https://www.geckoterminal.com?utm_source=ajeymarkets&utm_medium=referral",
          },
        },
        metas: metasWithTokens,
        _xray: traces,
      },
      { headers: { "Cache-Control": "public, max-age=30, s-maxage=60" } },
    );
  } catch (error) {
    return NextResponse.json(
      {
        error: error instanceof Error ? error.message : "Failed to load CoinGecko metas",
      },
      { status: 502, headers: { "Cache-Control": "no-store" } },
    );
  }
}
