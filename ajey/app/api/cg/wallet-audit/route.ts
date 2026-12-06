import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requestGuard } from "@/lib/server/http";
import { isCoinGeckoConfigured, type ApiTrace } from "@/lib/coingecko/client";
import { fetchWalletBalances, fetchWalletPnl } from "@/lib/coingecko/endpoints";
import { EXCLUDED_BASE_MINTS } from "@/lib/coingecko/discovery";
import { effectiveN } from "@/lib/coingecko/risk-engine";
import { inspectSolanaMints } from "@/lib/coingecko/solana-mints";

export const maxDuration = 25;

const walletAddressSchema = z.string().regex(/^[1-9A-HJ-NP-Za-km-z]{32,44}$/);

function toFiniteNum(v: unknown, fallback = 0): number {
  if (typeof v === "number") return Number.isFinite(v) ? v : fallback;
  if (typeof v === "string" && v.trim() !== "") {
    const n = Number(v);
    return Number.isFinite(n) ? n : fallback;
  }
  return fallback;
}

export async function GET(req: NextRequest) {
  const blocked = requestGuard(req, 30);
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

  const rawAddress = req.nextUrl.searchParams.get("address")?.trim() ?? "";
  const parsedAddr = walletAddressSchema.safeParse(rawAddress);
  if (!parsedAddr.success) {
    return NextResponse.json(
      { error: "Provide a valid base58 Solana wallet address." },
      { status: 400 },
    );
  }
  const address = parsedAddr.data;
  const traces: ApiTrace[] = [];

  try {
    const [balRes, pnlRes] = await Promise.all([
      fetchWalletBalances(address),
      fetchWalletPnl(address),
    ]);
    traces.push(balRes.trace, pnlRes.trace);

    const balAttrs =
      ((balRes.data as { data?: { attributes?: Record<string, unknown> } })?.data?.attributes ??
        {}) as Record<string, unknown>;
    const rawBalances = Array.isArray(balAttrs.balances)
      ? (balAttrs.balances as Array<Record<string, unknown>>)
      : [];

    const holdings = rawBalances
      .filter((b) => b.network === "solana" && typeof b.address === "string")
      .map((b) => {
        const mint = String(b.address);
        const valueUsd = b.value_usd != null ? toFiniteNum(b.value_usd, 0) : null;
        const reserveUsd = toFiniteNum(b.total_reserve_in_usd, 0);
        const isBaseReserve = EXCLUDED_BASE_MINTS.has(mint);
        return {
          mint,
          symbol: typeof b.symbol === "string" && b.symbol ? b.symbol : mint.slice(0, 5),
          name: typeof b.name === "string" && b.name ? b.name : mint.slice(0, 8),
          tokenType: typeof b.token_type === "string" ? b.token_type : "spl",
          balance: toFiniteNum(b.balance, 0),
          priceUsd: b.price_usd != null ? toFiniteNum(b.price_usd, 0) : null,
          valueUsd,
          change24hPct:
            b.h24_price_change_percentage != null
              ? toFiniteNum(b.h24_price_change_percentage, 0)
              : null,
          reserveUsd,
          isBaseReserve,
        };
      });

    // Check Solana mint/freeze authorities on top 20 SPL/T22 non-native holdings.
    const checkMints = holdings
      .filter((h) => !h.isBaseReserve && h.mint !== "11111111111111111111111111111111")
      .slice(0, 20)
      .map((h) => h.mint);

    let rpcMap = new Map<string, Awaited<ReturnType<typeof inspectSolanaMints>>[number]>();
    if (checkMints.length) {
      try {
        const inspected = await inspectSolanaMints(checkMints);
        rpcMap = new Map(inspected.map((r) => [r.mint, r]));
      } catch {
        // Optional RPC enrichment.
      }
    }

    const enrichedHoldings = holdings.map((h) => {
      const rpc = rpcMap.get(h.mint);
      return {
        ...h,
        mintAuthorityActive: rpc?.mintAuthorityActive ?? null,
        freezeAuthorityActive: rpc?.freezeAuthorityActive ?? null,
        thinLiquidity: !h.isBaseReserve && h.reserveUsd < 25_000,
        unvaluedToken: h.valueUsd === null || h.valueUsd <= 0,
      };
    });

    const valuedHoldings = enrichedHoldings.filter((h) => (h.valueUsd ?? 0) > 0);
    const totalValueUsd =
      valuedHoldings.reduce((s, h) => s + (h.valueUsd ?? 0), 0) ||
      toFiniteNum(balAttrs.total_value_usd, 0);

    const memeHoldings = valuedHoldings.filter((h) => !h.isBaseReserve);
    const memeValueUsd = memeHoldings.reduce((s, h) => s + (h.valueUsd ?? 0), 0);
    const thinExposureUsd = memeHoldings
      .filter((h) => h.thinLiquidity)
      .reduce((s, h) => s + (h.valueUsd ?? 0), 0);
    const authorityRiskHoldings = enrichedHoldings.filter(
      (h) => h.mintAuthorityActive === true || h.freezeAuthorityActive === true,
    );

    const walletEffN = effectiveN(valuedHoldings.map((h) => h.valueUsd ?? 0));
    const memeOnlyEffN = effectiveN(memeHoldings.map((h) => h.valueUsd ?? 0));
    const topHoldingSharePct =
      totalValueUsd > 0 && valuedHoldings.length
        ? (Math.max(...valuedHoldings.map((h) => h.valueUsd ?? 0)) / totalValueUsd) * 100
        : 0;

    // Parse PnL stats
    const pnlAttrs =
      ((pnlRes.data as { data?: { attributes?: Record<string, unknown> } })?.data?.attributes ??
        {}) as Record<string, unknown>;
    const rawStats = Array.isArray(pnlAttrs.token_stats)
      ? (pnlAttrs.token_stats as Array<Record<string, unknown>>)
      : [];

    const tokenStats = rawStats
      .filter((s) => s.network === "solana")
      .map((s) => {
        const realizedUsd = toFiniteNum(s.realized_pnl_usd, 0);
        const unrealizedUsd = toFiniteNum(s.unrealized_pnl_usd, 0);
        const buyUsd = toFiniteNum(s.total_buy_usd, 0);
        const sellUsd = toFiniteNum(s.total_sell_usd, 0);
        const buyCount = Math.trunc(toFiniteNum(s.total_buy_count, 0));
        const sellCount = Math.trunc(toFiniteNum(s.total_sell_count, 0));
        return {
          mint: String(s.address ?? ""),
          symbol: String(s.symbol ?? "TOKEN"),
          name: String(s.name ?? "Token"),
          realizedPnlUsd: realizedUsd,
          unrealizedPnlUsd: unrealizedUsd,
          netPnlUsd: realizedUsd + unrealizedUsd,
          totalBuyUsd: buyUsd,
          totalSellUsd: sellUsd,
          tradeCount: buyCount + sellCount,
        };
      });

    const winners = tokenStats.filter((t) => t.netPnlUsd > 0).length;
    const losers = tokenStats.filter((t) => t.netPnlUsd < 0).length;
    const grossTradedVolumeUsd = tokenStats.reduce(
      (s, t) => s + t.totalBuyUsd + t.totalSellUsd,
      0,
    );
    // Conservative 0.45% DEX fee + price-impact friction estimate across high-churn single-coin swaps vs single basket entry.
    const estimatedChurnFrictionUsd = grossTradedVolumeUsd * 0.0045;

    return NextResponse.json(
      {
        wallet: address,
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
        overview: {
          totalValueUsd: Number(totalValueUsd.toFixed(2)),
          totalHoldingsCount: Math.trunc(toFiniteNum(balAttrs.total_holdings, holdings.length)),
          memeExposureUsd: Number(memeValueUsd.toFixed(2)),
          memeSharePct:
            totalValueUsd > 0 ? Number(((memeValueUsd / totalValueUsd) * 100).toFixed(1)) : 0,
          thinLiquidityUsd: Number(thinExposureUsd.toFixed(2)),
          walletEffectiveN: Number(walletEffN.toFixed(2)),
          memeEffectiveN: Number(memeOnlyEffN.toFixed(2)),
          cult20TargetEffectiveN: 16.18,
          topHoldingSharePct: Number(topHoldingSharePct.toFixed(1)),
          authorityRedFlags: authorityRiskHoldings.length,
          unvaluedLookalikes: enrichedHoldings.filter((h) => h.unvaluedToken).length,
        },
        pnlSummary: {
          totalRealizedPnlUsd: Number(toFiniteNum(pnlAttrs.total_realized_pnl_usd, 0).toFixed(2)),
          totalUnrealizedPnlUsd: Number(
            toFiniteNum(pnlAttrs.total_unrealized_pnl_usd, 0).toFixed(2),
          ),
          trackedTokensCount: Math.trunc(toFiniteNum(pnlAttrs.total_tokens, tokenStats.length)),
          winners,
          losers,
          winRatePct:
            winners + losers > 0 ? Number(((winners / (winners + losers)) * 100).toFixed(1)) : 0,
          grossTradedVolumeUsd: Number(grossTradedVolumeUsd.toFixed(2)),
          estimatedChurnFrictionUsd: Number(estimatedChurnFrictionUsd.toFixed(2)),
        },
        holdings: enrichedHoldings.slice(0, 25),
        tokenStats: tokenStats.slice(0, 20),
        _xray: traces,
      },
      { headers: { "Cache-Control": "private, max-age=20" } },
    );
  } catch (error) {
    return NextResponse.json(
      {
        error: error instanceof Error ? error.message : "Wallet audit failed",
      },
      { status: 502, headers: { "Cache-Control": "no-store" } },
    );
  }
}
