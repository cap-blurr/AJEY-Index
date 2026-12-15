import { NextRequest, NextResponse } from "next/server";
import { requestGuard } from "@/lib/server/http";
import { isCoinGeckoConfigured, type ApiTrace } from "@/lib/coingecko/client";
import {
  fetchCategoryPools,
  fetchOnchainTokenInfo,
  fetchPoolLiquidityEvents,
  fetchSolanaMegafilter,
  fetchSolanaNewPools,
  fetchSolanaTrendingPools,
  fetchTokenHoldersChart,
  searchSolanaPools,
  type OnchainTokenInfo,
  type PoolLiquidityFlowSummary,
  type TokenHolderConviction,
} from "@/lib/coingecko/endpoints";
import { extractDiscoveryTokensFromPoolPayload } from "@/lib/coingecko/discovery";
import {
  computeBasketCapacityCap,
  computeDepthCapacityUsd,
  computeWeights,
  effectiveN,
  evaluateConstituentRisk,
} from "@/lib/coingecko/risk-engine";
import { computeAtomicMintBudget, inspectSolanaMints } from "@/lib/coingecko/solana-mints";

export const maxDuration = 30;

async function mapWithConcurrency<T, R>(
  items: T[],
  limit: number,
  worker: (item: T) => Promise<R>,
): Promise<R[]> {
  const out = new Array<R>(items.length);
  let cursor = 0;
  async function run() {
    while (cursor < items.length) {
      const i = cursor++;
      out[i] = await worker(items[i]);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, () => run()));
  return out;
}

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

  const sp = req.nextUrl.searchParams;
  const lane = sp.get("lane") ?? "megafilter";
  const category = sp.get("category")?.trim() ?? "";
  const query = sp.get("q")?.trim() ?? "";
  const enrichInfo = sp.get("enrich") === "1" || lane === "category";

  const traces: ApiTrace[] = [];

  try {
    let rawPayloads: unknown[] = [];

    if (lane === "category" && category) {
      const p1 = await fetchCategoryPools(category, { page: 1, sort: "h24_volume_usd_desc" });
      traces.push(p1.trace);
      rawPayloads.push(p1.data);

      const initialTokens = extractDiscoveryTokensFromPoolPayload(p1.data);
      if (initialTokens.length < 8) {
        try {
          const p2 = await fetchCategoryPools(category, { page: 2, sort: "h24_volume_usd_desc" });
          traces.push(p2.trace);
          rawPayloads.push(p2.data);
        } catch {
          // Page 2 is optional when a category is small.
        }
      }
    } else if (lane === "search" && query) {
      const res = await searchSolanaPools(query, 1);
      traces.push(res.trace);
      rawPayloads = [res.data];
    } else if (lane === "trending") {
      const res = await fetchSolanaTrendingPools(1);
      traces.push(res.trace);
      rawPayloads = [res.data];
    } else if (lane === "new") {
      const res = await fetchSolanaNewPools(1);
      traces.push(res.trace);
      rawPayloads = [res.data];
    } else {
      const res = await fetchSolanaMegafilter({
        reserveInUsdMin: 25_000,
        h24VolumeUsdMin: 40_000,
        poolCreatedHourMin: 6,
        txCountMin: 80,
        sort: "h6_trending",
        page: 1,
      });
      traces.push(res.trace);
      rawPayloads = [res.data];
    }

    const mergedByMint = new Map<string, ReturnType<typeof extractDiscoveryTokensFromPoolPayload>[number]>();
    for (const payload of rawPayloads) {
      for (const tok of extractDiscoveryTokensFromPoolPayload(payload)) {
        const prev = mergedByMint.get(tok.mint);
        if (!prev || tok.liquidityUsd > prev.liquidityUsd) {
          mergedByMint.set(tok.mint, tok);
        }
      }
    }

    // Keep liquid candidates first, bounded to 20 for snappy RPC + optional info checks.
    const candidates = [...mergedByMint.values()]
      .filter((t) => t.liquidityUsd >= 5_000)
      .sort((a, b) => b.volume24hUsd - a.volume24hUsd || b.liquidityUsd - a.liquidityUsd)
      .slice(0, 20);

    const mints = candidates.map((c) => c.mint);
    let rpcMap = new Map<string, Awaited<ReturnType<typeof inspectSolanaMints>>[number]>();
    if (mints.length) {
      try {
        const inspected = await inspectSolanaMints(mints);
        rpcMap = new Map(inspected.map((r) => [r.mint, r]));
      } catch {
        // Fallback gracefully if public Solana RPC temporarily rate-limits.
      }
    }

    const infoMap = new Map<string, OnchainTokenInfo>();
    const holderConvMap = new Map<string, TokenHolderConviction>();
    const lpFlowMap = new Map<string, PoolLiquidityFlowSummary>();

    // Enrich top 8 liquid candidates in parallel with Holder Conviction (7d) & LP Rug-Pull Detector
    await mapWithConcurrency(candidates.slice(0, 8), 4, async (c) => {
      const tasks: Promise<void>[] = [];
      if (enrichInfo) {
        tasks.push(
          fetchOnchainTokenInfo(c.mint)
            .then((r) => {
              infoMap.set(c.mint, r.info);
              traces.push(r.trace);
            })
            .catch(() => {}),
        );
      }
      tasks.push(
        fetchTokenHoldersChart(c.mint, "7")
          .then((r) => {
            holderConvMap.set(c.mint, r.conviction);
            traces.push(r.trace);
          })
          .catch(() => {}),
      );
      if (c.primaryPoolAddress) {
        tasks.push(
          fetchPoolLiquidityEvents(c.primaryPoolAddress, 15)
            .then((r) => {
              lpFlowMap.set(c.mint, r.summary);
              traces.push(r.trace);
            })
            .catch(() => {}),
        );
      }
      await Promise.all(tasks);
    });

    if (enrichInfo && candidates.length > 8) {
      await mapWithConcurrency(candidates.slice(8, 15), 4, async (c) => {
        try {
          const r = await fetchOnchainTokenInfo(c.mint);
          infoMap.set(c.mint, r.info);
          traces.push(r.trace);
        } catch {
          // Optional enrichment.
        }
      });
    }

    const tokens = candidates.map((c) => {
      const rpc = rpcMap.get(c.mint);
      const info = infoMap.get(c.mint);
      const holderConv = holderConvMap.get(c.mint);
      const lpFlow = lpFlowMap.get(c.mint);
      const mintAuthorityActive =
        rpc?.mintAuthorityActive ?? (info ? Boolean(info.mintAuthority) : null);
      const freezeAuthorityActive =
        rpc?.freezeAuthorityActive ?? (info ? Boolean(info.freezeAuthority) : null);
      const top10Pct = info?.top10HolderPct ?? null;

      const risk = evaluateConstituentRisk({
        mintAuthorityActive,
        freezeAuthorityActive,
        liquidityUsd: c.liquidityUsd,
        gtScore: info?.gtScore ?? null,
        lpAdjustedTop10Pct: top10Pct,
        devHoldingPct: info?.devHoldingPct ?? null,
        isHoneypot: info?.isHoneypot ?? null,
      });

      return {
        ...c,
        imageUrl: c.imageUrl ?? info?.imageUrl ?? null,
        standard: rpc?.standard ?? "spl",
        hasExtensions: rpc?.hasExtensions ?? false,
        decimals: rpc?.decimals ?? c.decimals ?? 6,
        mintAuthorityActive,
        freezeAuthorityActive,
        gtScore: info?.gtScore ?? null,
        holderCount: info?.holderCount ?? holderConv?.latestHolders ?? null,
        holderChange7dPct: holderConv?.changePct ?? null,
        holderConviction: holderConv?.conviction ?? null,
        lpNetFlowUsd: lpFlow?.netFlowUsd ?? null,
        lpRugAlert: lpFlow?.rugAlert ?? false,
        lpAdjustedTop10Pct: top10Pct,
        depthBudgetUsd: Number(computeDepthCapacityUsd(c.liquidityUsd, 0.02).toFixed(2)),
        risk,
      };
    });

    // Build suggested auto-bunched recipe (admitted/watch tokens with >=$25k liquidity, up to 12 names).
    const eligibleForAutoBunch = tokens
      .filter((t) => t.risk.verdict !== "REJECT" && t.liquidityUsd >= 25_000)
      .slice(0, 12);

    const weights = computeWeights(
      eligibleForAutoBunch.map((t) => ({
        mint: t.mint,
        mcap: t.marketCapUsd ?? t.fdvUsd ?? t.liquidityUsd * 4,
      })),
      "sqrt_mcap_capped",
      0.15,
    );
    const wMap = new Map(weights.map((w) => [w.mint, w.weight]));
    const splCount = eligibleForAutoBunch.filter((t) => t.standard !== "token-2022").length;
    const token2022Count = eligibleForAutoBunch.filter((t) => t.standard === "token-2022").length;

    const suggestedBundle = eligibleForAutoBunch.length
      ? {
          count: eligibleForAutoBunch.length,
          effectiveN: Number(effectiveN(weights.map((w) => w.weight)).toFixed(2)),
          atomicMintBudget: computeAtomicMintBudget({ splCount, token2022Count }),
          capacityCap: computeBasketCapacityCap(
            eligibleForAutoBunch.map((t) => ({
              mint: t.mint,
              symbol: t.symbol,
              weight: wMap.get(t.mint) ?? 1 / eligibleForAutoBunch.length,
              tokenBudgetUsd: t.depthBudgetUsd,
            })),
          ),
          mints: eligibleForAutoBunch.map((t) => t.mint),
        }
      : null;

    return NextResponse.json(
      {
        lane,
        category: category || null,
        query: query || null,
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
        tokens,
        suggestedBundle,
        _xray: traces,
      },
      { headers: { "Cache-Control": "public, max-age=20, s-maxage=45" } },
    );
  } catch (error) {
    return NextResponse.json(
      {
        error: error instanceof Error ? error.message : "Discovery query failed",
      },
      { status: 502, headers: { "Cache-Control": "no-store" } },
    );
  }
}
