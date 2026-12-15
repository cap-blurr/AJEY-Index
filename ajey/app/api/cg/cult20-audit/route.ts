import { NextRequest, NextResponse } from "next/server";
import snapshot from "@/data/market-snapshot.json";
import { requestGuard } from "@/lib/server/http";
import { isCoinGeckoConfigured, type ApiTrace } from "@/lib/coingecko/client";
import {
  fetchOnchainTokenInfo,
  fetchOnchainTokenPrices,
  fetchOnchainTokensMulti,
  fetchPoolLiquidityEvents,
  fetchTokenHoldersChart,
  fetchTokenTopHolders,
  type OnchainSimplePrice,
  type OnchainTokenInfo,
  type OnchainTokenMultiItem,
  type PoolLiquidityFlowSummary,
  type TokenHolderConviction,
  type TokenHolderEntry,
} from "@/lib/coingecko/endpoints";
import {
  computeBasketCapacityCap,
  computeDepthCapacityUsd,
  computeWeights,
  effectiveN,
  evaluateConstituentRisk,
  lpAdjustedTop10Share,
} from "@/lib/coingecko/risk-engine";
import { computeAtomicMintBudget, inspectSolanaMints } from "@/lib/coingecko/solana-mints";

export const maxDuration = 30;

async function mapWithConcurrency<T, R>(
  items: T[],
  limit: number,
  worker: (item: T) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let cursor = 0;

  async function run() {
    while (cursor < items.length) {
      const idx = cursor++;
      results[idx] = await worker(items[idx]);
    }
  }

  const pool = Array.from({ length: Math.min(limit, items.length) }, () => run());
  await Promise.all(pool);
  return results;
}

export async function GET(req: NextRequest) {
  const blocked = requestGuard(req, 20);
  if (blocked) return blocked;

  const cult20 = snapshot.indexes.find((i) => i.id === "meme20");
  if (!cult20) {
    return NextResponse.json({ error: "CULT20 definition not found in snapshot." }, { status: 404 });
  }

  const mints = cult20.holdings.map((h) => h.mint);
  const traces: ApiTrace[] = [];
  const coingeckoConfigured = isCoinGeckoConfigured();

  try {
    const rpcInspections = await inspectSolanaMints(mints);
    const rpcByMint = new Map(rpcInspections.map((r) => [r.mint, r]));

    let multiByMint: Record<string, OnchainTokenMultiItem> = {};
    let simplePricesByMint: Record<string, OnchainSimplePrice> = {};
    const infoByMint = new Map<string, OnchainTokenInfo>();
    const holdersByMint = new Map<string, TokenHolderEntry[]>();
    const holderConvByMint = new Map<string, TokenHolderConviction>();
    const lpFlowByMint = new Map<string, PoolLiquidityFlowSummary>();
    const enrichmentWarnings: string[] = [];

    if (coingeckoConfigured) {
      await Promise.all([
        fetchOnchainTokensMulti(mints)
          .then((multiRes) => {
            multiByMint = multiRes.tokens;
            traces.push(...multiRes.traces);
          })
          .catch((err) => {
            enrichmentWarnings.push(
              `tokens/multi enrichment failed: ${err instanceof Error ? err.message : "unknown error"}`,
            );
          }),
        fetchOnchainTokenPrices(mints)
          .then((pxRes) => {
            simplePricesByMint = pxRes.prices;
            traces.push(...pxRes.traces);
          })
          .catch(() => {
            // optional 24h change enrichment
          }),
      ]);

      await mapWithConcurrency(mints, 5, async (mint) => {
        const primaryPool = multiByMint[mint]?.topPoolAddresses?.[0];
        await Promise.all([
          fetchOnchainTokenInfo(mint)
            .then((infoRes) => {
              infoByMint.set(mint, infoRes.info);
              traces.push(infoRes.trace);
            })
            .catch(() => {}),
          fetchTokenTopHolders(mint, 20)
            .then((holdersRes) => {
              holdersByMint.set(mint, holdersRes.holders);
              traces.push(holdersRes.trace);
            })
            .catch(() => {}),
          fetchTokenHoldersChart(mint, "7")
            .then((convRes) => {
              holderConvByMint.set(mint, convRes.conviction);
              traces.push(convRes.trace);
            })
            .catch(() => {}),
          primaryPool
            ? fetchPoolLiquidityEvents(primaryPool, 10)
                .then((lpRes) => {
                  lpFlowByMint.set(mint, lpRes.summary);
                  traces.push(lpRes.trace);
                })
                .catch(() => {})
            : Promise.resolve(),
        ]);
      });
    }

    const constituents = cult20.holdings.map((h) => {
      const rpc = rpcByMint.get(h.mint);
      const multi = multiByMint[h.mint];
      const info = infoByMint.get(h.mint);
      const holders = holdersByMint.get(h.mint);
      const holderConv = holderConvByMint.get(h.mint);
      const lpFlow = lpFlowByMint.get(h.mint);

      const knownPools = new Set(multi?.topPoolAddresses ?? []);
      const concentration = holders?.length
        ? lpAdjustedTop10Share(holders, knownPools)
        : null;

      const mintAuthorityActive =
        rpc?.mintAuthorityActive ?? (info ? Boolean(info.mintAuthority) : null);
      const freezeAuthorityActive =
        rpc?.freezeAuthorityActive ?? (info ? Boolean(info.freezeAuthority) : null);
      const liquidityUsd = multi?.totalReserveUsd ?? 0;
      const mcapUsd = multi?.marketCapUsd ?? multi?.fdvUsd ?? 0;
      const lpAdjustedTop10Pct =
        concentration?.lpAdjustedTop10Pct ?? info?.top10HolderPct ?? null;

      const risk = coingeckoConfigured
        ? evaluateConstituentRisk({
            mintAuthorityActive,
            freezeAuthorityActive,
            liquidityUsd,
            gtScore: info?.gtScore ?? null,
            lpAdjustedTop10Pct,
            devHoldingPct: info?.devHoldingPct ?? null,
            isHoneypot: info?.isHoneypot ?? null,
          })
        : evaluateConstituentRisk({
            mintAuthorityActive,
            freezeAuthorityActive,
            liquidityUsd: 25_000, // Unknown without CoinGecko; RPC authority gates still execute.
            gtScore: null,
            lpAdjustedTop10Pct: null,
          });

      return {
        mint: h.mint,
        symbol: h.symbol,
        name: h.name,
        imageUrl: multi?.imageUrl ?? info?.imageUrl ?? null,
        primaryPoolAddress: multi?.topPoolAddresses?.[0] ?? null,
        referencePrice: h.referencePrice,
        standard: rpc?.standard ?? "unknown",
        hasExtensions: rpc?.hasExtensions ?? false,
        decimals: rpc?.decimals ?? multi?.decimals ?? null,
        mintAuthorityActive,
        freezeAuthorityActive,
        livePriceUsd: multi?.priceUsd ?? simplePricesByMint[h.mint]?.priceUsd ?? null,
        priceChange24hPct: simplePricesByMint[h.mint]?.priceChange24hPct ?? null,
        marketCapUsd: mcapUsd || simplePricesByMint[h.mint]?.marketCapUsd || null,
        liquidityUsd: multi?.totalReserveUsd ?? null,
        volume24hUsd: multi?.volume24hUsd ?? simplePricesByMint[h.mint]?.volume24hUsd ?? null,
        gtScore: info?.gtScore ?? null,
        holderCount: info?.holderCount ?? holderConv?.latestHolders ?? null,
        holderChange7dPct: holderConv?.changePct ?? null,
        holderConviction: holderConv?.conviction ?? null,
        lpNetFlowUsd: lpFlow?.netFlowUsd ?? null,
        lpRugAlert: lpFlow?.rugAlert ?? false,
        rawTop10Pct: concentration?.rawTop10Pct ?? info?.top10HolderPct ?? null,
        lpAdjustedTop10Pct,
        excludedPoolHolders: concentration?.excludedPoolHolders ?? 0,
        depthBudgetUsd: computeDepthCapacityUsd(liquidityUsd, 0.02),
        risk,
      };
    });

    const splCount = constituents.filter((c) => c.standard === "spl").length;
    const token2022Count = constituents.filter((c) => c.standard === "token-2022").length;

    const normalBudget = computeAtomicMintBudget({
      splCount,
      token2022Count,
      includeSolRebalanceLeg: false,
    });
    const rebalanceBudget = computeAtomicMintBudget({
      splCount,
      token2022Count,
      includeSolRebalanceLeg: true,
    });

    const weightInputs = constituents.map((c) => ({
      mint: c.mint,
      mcap: c.marketCapUsd ?? 1,
    }));
    const equalW = computeWeights(weightInputs, "equal");
    const mcapW = computeWeights(weightInputs, "mcap");
    const sqrtCappedW = computeWeights(weightInputs, "sqrt_mcap_capped", 0.1);

    const weightMap = new Map(sqrtCappedW.map((w) => [w.mint, w.weight]));
    const capacityCap = coingeckoConfigured
      ? computeBasketCapacityCap(
          constituents.map((c) => ({
            mint: c.mint,
            symbol: c.symbol,
            weight: weightMap.get(c.mint) ?? 1 / constituents.length,
            tokenBudgetUsd: c.depthBudgetUsd,
          })),
        )
      : null;

    return NextResponse.json(
      {
        basket: {
          id: cult20.id,
          ticker: cult20.ticker,
          name: cult20.name,
          constituentCount: constituents.length,
        },
        coingeckoConfigured,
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
        atomicMintBudget: {
          splCount,
          token2022Count,
          normal: normalBudget,
          duringRebalance: rebalanceBudget,
        },
        weightingComparison: coingeckoConfigured
          ? {
              equalEffectiveN: Number(effectiveN(equalW.map((w) => w.weight)).toFixed(2)),
              mcapEffectiveN: Number(effectiveN(mcapW.map((w) => w.weight)).toFixed(2)),
              sqrtCappedEffectiveN: Number(
                effectiveN(sqrtCappedW.map((w) => w.weight)).toFixed(2),
              ),
              sqrtCappedWeights: sqrtCappedW,
            }
          : null,
        capacityCap,
        constituents,
        warnings: enrichmentWarnings,
        _xray: traces,
      },
      { headers: { "Cache-Control": "public, max-age=30, s-maxage=60" } },
    );
  } catch (error) {
    return NextResponse.json(
      {
        error: error instanceof Error ? error.message : "Failed to run CULT20 audit",
      },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}
