import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { boundedJson, requestGuard } from "@/lib/server/http";
import { isCoinGeckoConfigured, type ApiTrace } from "@/lib/coingecko/client";
import {
  fetchCoinMarketChartById,
  fetchOnchainTokenPrices,
  fetchOnchainTokensMulti,
  fetchPoolOhlcv,
  fetchTokenOhlcv,
} from "@/lib/coingecko/endpoints";
import {
  simulateBasketBacktest,
  type BacktestBarInput,
  type BacktestConstituentMeta,
} from "@/lib/coingecko/discovery";
import { computeWeights } from "@/lib/coingecko/risk-engine";

export const maxDuration = 30;

const RWA_MINTS: Record<
  "GLDx" | "SGOVx" | "SPYx" | "SOL",
  { mint: string; fallbackCoinId?: string }
> = {
  GLDx: { mint: "Xsv9hRk1z5ystj9MhnA7Lq4vjSsLwzL2nxrwmwtD3re", fallbackCoinId: "pax-gold" },
  SGOVx: { mint: "XsYD72ntjj7ZwoFDZCDmN2gamTcLpnywqvG7PQN5vCN" },
  SPYx: { mint: "XsoCS1TfEyfFhfvj8EtZ528L3CaKBDBRqRapnBbDF2W" },
  SOL: { mint: "So11111111111111111111111111111111111111112", fallbackCoinId: "solana" },
};

const requestSchema = z.object({
  constituents: z
    .array(
      z.object({
        mint: z.string().regex(/^[1-9A-HJ-NP-Za-km-z]{32,44}$/),
        symbol: z.string().max(40),
        mcap: z.number().nonnegative().finite(),
        primaryPoolAddress: z
          .string()
          .regex(/^[1-9A-HJ-NP-Za-km-z]{32,44}$/)
          .optional(),
      }),
    )
    .min(1)
    .max(20),
  rule: z.enum(["sqrt_mcap_capped", "equal", "mcap"]).default("sqrt_mcap_capped"),
  maxCap: z.number().min(0.05).max(1).default(0.1),
  sleeve: z
    .object({
      asset: z.enum(["GLDx", "SGOVx", "SPYx", "SOL"]),
      pct: z.number().min(0).max(40),
    })
    .optional(),
  days: z
    .union([
      z.literal(7),
      z.literal(30),
      z.literal(90),
      z.literal(180),
      z.literal(365),
    ])
    .default(90),
  annualStreamingFeeBps: z.number().min(0).max(500).default(200),
  zapEachWayFeeBps: z.number().min(0).max(200).default(60),
});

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

export async function POST(req: NextRequest) {
  const blocked = requestGuard(req, 25);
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

  let body: z.infer<typeof requestSchema>;
  try {
    body = requestSchema.parse(await boundedJson(req, 32_000));
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Invalid backtest payload" },
      { status: 400 },
    );
  }

  const traces: ApiTrace[] = [];
  const isShortWindow = body.days === 7;
  const bucketSeconds = isShortWindow ? 14_400 : 86_400;

  try {
    const allMints = body.constituents.map((c) => c.mint);
    const sleeveCfg = body.sleeve && body.sleeve.pct > 0 ? RWA_MINTS[body.sleeve.asset] : null;
    if (sleeveCfg && body.sleeve?.asset !== "SOL") {
      allMints.push(sleeveCfg.mint);
    }

    const poolByMint = new Map<string, string>();
    const metaByMint: Record<string, BacktestConstituentMeta> = {};

    for (const c of body.constituents) {
      if (c.primaryPoolAddress) poolByMint.set(c.mint, c.primaryPoolAddress);
      metaByMint[c.mint] = {
        symbol: c.symbol,
        name: c.symbol,
        marketCapUsd: c.mcap > 0 ? c.mcap : null,
      };
    }

    // Fetch live CoinGecko Pro tokens/multi + simple token_price in parallel so we maximize
    // pool reserves, 24h DEX volume, 24h % change, market cap, token logos, and top pools.
    const [multiRes, simpleRes] = await Promise.all([
      fetchOnchainTokensMulti(allMints).catch(() => null),
      fetchOnchainTokenPrices(body.constituents.map((c) => c.mint)).catch(() => null),
    ]);

    if (multiRes) {
      traces.push(...multiRes.traces);
      for (const [mint, row] of Object.entries(multiRes.tokens)) {
        if (!poolByMint.has(mint) && row.topPoolAddresses[0]) {
          poolByMint.set(mint, row.topPoolAddresses[0]);
        }
        const prev = metaByMint[mint] ?? {};
        metaByMint[mint] = {
          ...prev,
          symbol: row.symbol ?? prev.symbol,
          name: row.name ?? row.symbol ?? prev.name,
          imageUrl: row.imageUrl ?? null,
          priceUsd: row.priceUsd ?? prev.priceUsd ?? null,
          marketCapUsd: row.marketCapUsd ?? row.fdvUsd ?? prev.marketCapUsd ?? null,
          liquidityUsd: row.totalReserveUsd ?? null,
          volume24hUsd: row.volume24hUsd ?? null,
        };
      }
    }

    if (simpleRes) {
      traces.push(...simpleRes.traces);
      for (const [mint, px] of Object.entries(simpleRes.prices)) {
        const prev = metaByMint[mint] ?? {};
        metaByMint[mint] = {
          ...prev,
          priceUsd: prev.priceUsd ?? px.priceUsd,
          priceChange24hPct: px.priceChange24hPct,
          volume24hUsd: prev.volume24hUsd ?? px.volume24hUsd,
          marketCapUsd: prev.marketCapUsd ?? px.marketCapUsd,
        };
      }
    }

    const seriesByMint: Record<string, BacktestBarInput[]> = {};
    await mapWithConcurrency(body.constituents, 4, async (c) => {
      // 1. Prefer token-level aggregated OHLCV across ALL Solana pools (survives pool migrations).
      try {
        const tokOhlcv = isShortWindow
          ? await fetchTokenOhlcv(c.mint, "hour", { aggregate: 4, limit: 42 })
          : await fetchTokenOhlcv(c.mint, "day", { limit: body.days });
        traces.push(tokOhlcv.trace);
        if (tokOhlcv.bars.length >= 2) {
          seriesByMint[c.mint] = tokOhlcv.bars.map((b) => ({
            timestamp: b.timestamp,
            close: b.close,
            high: b.high,
            low: b.low,
            volumeUsd: b.volumeUsd,
          }));
          return;
        }
      } catch {
        // Fallback cleanly to primary pool OHLCV below.
      }

      // 2. Fallback to primary pool OHLCV when token-level OHLCV is sparse.
      const pool = poolByMint.get(c.mint);
      if (!pool) return;
      try {
        const ohlcv = isShortWindow
          ? await fetchPoolOhlcv(pool, "hour", { aggregate: 4, limit: 42 })
          : await fetchPoolOhlcv(pool, "day", { limit: body.days });
        traces.push(ohlcv.trace);
        if (ohlcv.bars.length >= 2) {
          seriesByMint[c.mint] = ohlcv.bars.map((b) => ({
            timestamp: b.timestamp,
            close: b.close,
            high: b.high,
            low: b.low,
            volumeUsd: b.volumeUsd,
          }));
        }
      } catch {
        // Skip constituent only if CoinGecko has no OHLCV.
      }
    });

    // Benchmark SOL chart (CoinGecko auto-returns hourly points for days <= 90 and daily for > 90)
    let benchmarkSeries: Array<{ timestamp: number; close: number }> | undefined;
    try {
      const solChart = await fetchCoinMarketChartById("solana", body.days);
      traces.push(solChart.trace);
      benchmarkSeries = solChart.prices;
    } catch {
      benchmarkSeries = undefined;
    }

    // Compute meme weights using live CoinGecko marketCapUsd when available
    const rawMemeWeights = computeWeights(
      body.constituents.map((c) => {
        const liveMc = metaByMint[c.mint]?.marketCapUsd;
        return {
          mint: c.mint,
          mcap: liveMc && liveMc > 0 ? liveMc : c.mcap || 1,
        };
      }),
      body.rule,
      body.maxCap,
    );

    const sleeveFraction = body.sleeve && body.sleeve.pct > 0 ? body.sleeve.pct / 100 : 0;
    const weightsByMint: Record<string, number> = {};
    for (const w of rawMemeWeights) {
      weightsByMint[w.mint] = w.weight * (1 - sleeveFraction);
    }

    if (sleeveCfg && sleeveFraction > 0 && body.sleeve) {
      const sleeveKey = `SLEEVE_${body.sleeve.asset}`;
      let sleeveSeries: BacktestBarInput[] | null = null;

      if (body.sleeve.asset === "SOL" && benchmarkSeries?.length) {
        sleeveSeries = benchmarkSeries;
      } else {
        const rwaPool = poolByMint.get(sleeveCfg.mint);
        if (rwaPool) {
          try {
            const ohlcv = isShortWindow
              ? await fetchPoolOhlcv(rwaPool, "hour", { aggregate: 4, limit: 42 })
              : await fetchPoolOhlcv(rwaPool, "day", { limit: body.days });
            traces.push(ohlcv.trace);
            if (ohlcv.bars.length >= 5) {
              sleeveSeries = ohlcv.bars.map((b) => ({
                timestamp: b.timestamp,
                close: b.close,
                high: b.high,
                low: b.low,
                volumeUsd: b.volumeUsd,
              }));
            }
          } catch {
            sleeveSeries = null;
          }
        }
        if (!sleeveSeries && sleeveCfg.fallbackCoinId) {
          try {
            const fallback = await fetchCoinMarketChartById(sleeveCfg.fallbackCoinId, body.days);
            traces.push(fallback.trace);
            sleeveSeries = fallback.prices;
          } catch {
            sleeveSeries = null;
          }
        }
        if (!sleeveSeries && body.sleeve.asset === "SGOVx" && benchmarkSeries?.length) {
          const t0 = benchmarkSeries[0].timestamp;
          sleeveSeries = benchmarkSeries.map((pt) => ({
            timestamp: pt.timestamp,
            close: 100 * Math.pow(1.045, Math.max(0, (pt.timestamp - t0) / 86_400) / 365),
          }));
        }
      }

      if (sleeveSeries && sleeveSeries.length >= 2) {
        seriesByMint[sleeveKey] = sleeveSeries;
        weightsByMint[sleeveKey] = sleeveFraction;
        metaByMint[sleeveKey] = {
          symbol: body.sleeve.asset,
          name: `${body.sleeve.asset} Sleeve`,
        };
      }
    }

    const summary = simulateBasketBacktest({
      seriesByMint,
      weightsByMint,
      metaByMint,
      benchmarkSeries,
      annualStreamingFeeRate: body.annualStreamingFeeBps / 10_000,
      zapEachWayFeeRate: body.zapEachWayFeeBps / 10_000,
      bucketSeconds,
    });

    if (!summary) {
      return NextResponse.json(
        {
          error: "Insufficient historical pool OHLCV bars to backtest this selection.",
          _xray: traces,
        },
        { status: 422 },
      );
    }

    return NextResponse.json(
      {
        summary,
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
        _xray: traces,
      },
      { headers: { "Cache-Control": "private, max-age=60" } },
    );
  } catch (error) {
    return NextResponse.json(
      {
        error: error instanceof Error ? error.message : "Backtest failed",
      },
      { status: 502 },
    );
  }
}
