import type Coingecko from "@coingecko/coingecko-typescript";
import { z } from "zod";
import { cgSdkCall, type ApiTrace } from "./client.ts";

if (typeof window !== "undefined") {
  throw new Error("lib/coingecko/endpoints.ts is server-only.");
}

const SOLANA_MINT_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const COINGECKO_ID_RE = /^[a-z0-9][a-z0-9-_]{0,120}$/;

function assertSolanaAddress(address: string, label = "address"): string {
  const trimmed = address.trim();
  if (!SOLANA_MINT_RE.test(trimmed)) {
    throw new Error(`Invalid Solana ${label}`);
  }
  return trimmed;
}

function assertCoinGeckoId(id: string): string {
  const trimmed = id.trim();
  if (!COINGECKO_ID_RE.test(trimmed)) {
    throw new Error("Invalid CoinGecko asset ID");
  }
  return trimmed;
}

function chunkAddresses(addresses: string[], maxPerCall = 30): string[][] {
  const clean = [...new Set(addresses.map((a) => assertSolanaAddress(a)))];
  const chunks: string[][] = [];
  for (let i = 0; i < clean.length; i += maxPerCall) {
    chunks.push(clean.slice(i, i + maxPerCall));
  }
  return chunks;
}

const numLike = z
  .union([z.number(), z.string()])
  .transform((v) => {
    const n = typeof v === "number" ? v : Number(v);
    return Number.isFinite(n) ? n : null;
  })
  .nullable()
  .optional();

const pingSchema = z.object({
  gecko_says: z.string(),
});

const keyUsageSchema = z
  .object({
    plan: z.string().optional(),
    rate_limit_request_per_minute: z.number().optional(),
    monthly_call_credit: z.number().optional(),
    current_total_monthly_calls: z.number().optional(),
    current_remaining_monthly_calls: z.number().optional(),
  })
  .passthrough();

export type KeyUsageSummary = {
  plan: string | null;
  rateLimitRpm: number | null;
  monthlyCallCredit: number | null;
  currentTotalMonthlyCalls: number | null;
  currentRemainingMonthlyCalls: number | null;
};

export async function fetchPing(): Promise<{ geckoSays: string; trace: ApiTrace }> {
  const { data, trace } = await cgSdkCall<Coingecko.PingGetResponse>(
    "/ping",
    (sdk, reqOpts) => sdk.ping.get(reqOpts),
    {
      ttlMs: 15_000,
      source: "coingecko",
      plan: "All",
    },
  );
  const parsed = pingSchema.parse(data);
  return { geckoSays: parsed.gecko_says, trace };
}

export async function fetchKeyUsage(): Promise<{ usage: KeyUsageSummary; trace: ApiTrace }> {
  const { data, trace } = await cgSdkCall<Coingecko.KeyGetResponse>(
    "/key",
    (sdk, reqOpts) => sdk.key.get(reqOpts),
    {
      ttlMs: 30_000,
      source: "coingecko",
      plan: "All",
    },
  );
  const parsed = keyUsageSchema.parse(data);
  return {
    usage: {
      plan: parsed.plan ?? null,
      rateLimitRpm: parsed.rate_limit_request_per_minute ?? null,
      monthlyCallCredit: parsed.monthly_call_credit ?? null,
      currentTotalMonthlyCalls: parsed.current_total_monthly_calls ?? null,
      currentRemainingMonthlyCalls: parsed.current_remaining_monthly_calls ?? null,
    },
    trace,
  };
}

export async function fetchSimpleCoinPrices(
  ids: string[],
  vsCurrency = "usd",
): Promise<{ prices: Coingecko.Simple.PriceGetResponse; trace: ApiTrace }> {
  const cleanIds = ids.map((id) => assertCoinGeckoId(id)).join(",");
  const sdkParams: Coingecko.Simple.PriceGetParams = {
    ids: cleanIds,
    vs_currencies: vsCurrency,
    include_24hr_change: true,
    include_24hr_vol: true,
    include_market_cap: true,
  };
  const { data, trace } = await cgSdkCall<Coingecko.Simple.PriceGetResponse>(
    "/simple/price",
    (sdk, reqOpts) => sdk.simple.price.get(sdkParams, reqOpts),
    {
      params: {
        ids: cleanIds,
        vs_currencies: vsCurrency,
        include_24hr_change: true,
      },
      ttlMs: 30_000,
      source: "coingecko",
      plan: "All",
    },
  );
  return { prices: data, trace };
}

export type OnchainSimplePrice = {
  mint: string;
  priceUsd: number | null;
  volume24hUsd: number | null;
  priceChange24hPct: number | null;
  marketCapUsd: number | null;
};

const simpleTokenPriceResponseSchema = z.object({
  data: z.object({
    attributes: z.object({
      token_prices: z.record(z.string(), z.string().nullable()).default({}),
      h24_volume_usd: z.record(z.string(), z.string().nullable()).optional(),
      h24_price_change_percentage: z.record(z.string(), z.string().nullable()).optional(),
      market_cap_usd: z.record(z.string(), z.string().nullable()).optional(),
    }),
  }),
});

export async function fetchOnchainTokenPrices(
  addresses: string[],
): Promise<{ prices: Record<string, OnchainSimplePrice>; traces: ApiTrace[] }> {
  const chunks = chunkAddresses(addresses, 30);
  const prices: Record<string, OnchainSimplePrice> = {};
  const traces: ApiTrace[] = [];

  for (const chunk of chunks) {
    const joined = chunk.join(",");
    const sdkParams: Coingecko.Onchain.Simple.Networks.TokenPriceGetAddressesParams = {
      network: "solana",
      include_24hr_vol: true,
      include_24hr_price_change: true,
      include_market_cap: true,
    };
    const { data, trace } =
      await cgSdkCall<Coingecko.Onchain.Simple.Networks.TokenPriceGetAddressesResponse>(
        `/onchain/simple/networks/solana/token_price/${joined}`,
        (sdk, reqOpts) =>
          sdk.onchain.simple.networks.tokenPrice.getAddresses(joined, sdkParams, reqOpts),
        {
          params: {
            include_24hr_vol: true,
            include_24hr_price_change: true,
            include_market_cap: true,
          },
          ttlMs: 45_000,
          source: "geckoterminal",
          plan: "All",
        },
      );
    traces.push(trace);
    const parsed = simpleTokenPriceResponseSchema.parse(data);
    const attrs = parsed.data.attributes;
    for (const mint of chunk) {
      const p = attrs.token_prices[mint];
      const vol = attrs.h24_volume_usd?.[mint];
      const chg = attrs.h24_price_change_percentage?.[mint];
      const mc = attrs.market_cap_usd?.[mint];
      prices[mint] = {
        mint,
        priceUsd: p != null && Number.isFinite(Number(p)) ? Number(p) : null,
        volume24hUsd: vol != null && Number.isFinite(Number(vol)) ? Number(vol) : null,
        priceChange24hPct: chg != null && Number.isFinite(Number(chg)) ? Number(chg) : null,
        marketCapUsd: mc != null && Number.isFinite(Number(mc)) ? Number(mc) : null,
      };
    }
  }

  return { prices, traces };
}

export type OnchainTokenInfo = {
  mint: string;
  name: string | null;
  symbol: string | null;
  imageUrl: string | null;
  coingeckoCoinId: string | null;
  gtScore: number | null;
  gtScoreDetails: Record<string, number> | null;
  mintAuthority: string | null;
  freezeAuthority: string | null;
  holderCount: number | null;
  top10HolderPct: number | null;
  devHoldingPct: number | null;
  isHoneypot: boolean | null;
};

const tokenInfoResponseSchema = z.object({
  data: z.object({
    attributes: z
      .object({
        address: z.string().optional(),
        name: z.string().nullable().optional(),
        symbol: z.string().nullable().optional(),
        image_url: z.string().nullable().optional(),
        coingecko_coin_id: z.string().nullable().optional(),
        gt_score: z.number().nullable().optional(),
        gt_score_details: z.record(z.string(), z.number()).nullable().optional(),
        mint_authority: z.string().nullable().optional(),
        freeze_authority: z.string().nullable().optional(),
        is_honeypot: z.boolean().nullable().optional(),
        holders: z
          .object({
            count: z.number().nullable().optional(),
            distribution_percentage: z
              .object({
                top_10: numLike,
                dev: numLike,
              })
              .passthrough()
              .nullable()
              .optional(),
          })
          .passthrough()
          .nullable()
          .optional(),
      })
      .passthrough(),
  }),
});

export async function fetchOnchainTokenInfo(
  address: string,
): Promise<{ info: OnchainTokenInfo; trace: ApiTrace }> {
  const mint = assertSolanaAddress(address, "mint");
  const sdkParams: Coingecko.Onchain.Networks.Tokens.InfoGetParams = {
    network: "solana",
  };
  const { data, trace } = await cgSdkCall<Coingecko.Onchain.Networks.Tokens.InfoGetResponse>(
    `/onchain/networks/solana/tokens/${mint}/info`,
    (sdk, reqOpts) => sdk.onchain.networks.tokens.info.get(mint, sdkParams, reqOpts),
    {
      ttlMs: 120_000,
      source: "geckoterminal",
      plan: "All",
    },
  );
  const parsed = tokenInfoResponseSchema.parse(data);
  const a = parsed.data.attributes;
  return {
    info: {
      mint,
      name: a.name ?? null,
      symbol: a.symbol ?? null,
      imageUrl: a.image_url ?? null,
      coingeckoCoinId: a.coingecko_coin_id ?? null,
      gtScore: a.gt_score ?? null,
      gtScoreDetails: a.gt_score_details ?? null,
      mintAuthority: a.mint_authority ?? null,
      freezeAuthority: a.freeze_authority ?? null,
      holderCount: a.holders?.count ?? null,
      top10HolderPct: a.holders?.distribution_percentage?.top_10 ?? null,
      devHoldingPct: a.holders?.distribution_percentage?.dev ?? null,
      isHoneypot: a.is_honeypot ?? null,
    },
    trace,
  };
}

export type OnchainTokenMultiItem = {
  mint: string;
  name: string | null;
  symbol: string | null;
  imageUrl: string | null;
  decimals: number | null;
  priceUsd: number | null;
  fdvUsd: number | null;
  marketCapUsd: number | null;
  totalReserveUsd: number | null;
  volume24hUsd: number | null;
  topPoolAddresses: string[];
};

const tokensMultiSchema = z.object({
  data: z.array(
    z.object({
      id: z.string(),
      attributes: z
        .object({
          address: z.string(),
          name: z.string().nullable().optional(),
          symbol: z.string().nullable().optional(),
          image_url: z.string().nullable().optional(),
          decimals: z.number().nullable().optional(),
          price_usd: numLike,
          fdv_usd: numLike,
          market_cap_usd: numLike,
          total_reserve_in_usd: numLike,
          volume_usd: z.object({ h24: numLike }).optional(),
        })
        .passthrough(),
      relationships: z
        .object({
          top_pools: z
            .object({
              data: z.array(z.object({ id: z.string() })).optional(),
            })
            .optional(),
        })
        .optional(),
    }),
  ),
});

export async function fetchOnchainTokensMulti(
  addresses: string[],
): Promise<{ tokens: Record<string, OnchainTokenMultiItem>; traces: ApiTrace[] }> {
  const chunks = chunkAddresses(addresses, 30);
  const tokens: Record<string, OnchainTokenMultiItem> = {};
  const traces: ApiTrace[] = [];

  for (const chunk of chunks) {
    const joined = chunk.join(",");
    const sdkParams: Coingecko.Onchain.Networks.Tokens.MultiGetAddressesParams = {
      network: "solana",
      include: "top_pools",
    };
    const { data, trace } =
      await cgSdkCall<Coingecko.Onchain.Networks.Tokens.MultiGetAddressesResponse>(
        `/onchain/networks/solana/tokens/multi/${joined}`,
        (sdk, reqOpts) =>
          sdk.onchain.networks.tokens.multi.getAddresses(joined, sdkParams, reqOpts),
        {
          params: { include: "top_pools" },
          ttlMs: 60_000,
          source: "geckoterminal",
          plan: "All",
        },
      );
    traces.push(trace);
    const parsed = tokensMultiSchema.parse(data);
    for (const row of parsed.data) {
      const a = row.attributes;
      const topPoolAddresses = (row.relationships?.top_pools?.data ?? []).map((p) =>
        p.id.replace(/^solana_/, ""),
      );
      tokens[a.address] = {
        mint: a.address,
        name: a.name ?? null,
        symbol: a.symbol ?? null,
        imageUrl: a.image_url ?? null,
        decimals: a.decimals ?? null,
        priceUsd: a.price_usd ?? null,
        fdvUsd: a.fdv_usd ?? null,
        marketCapUsd: a.market_cap_usd ?? null,
        totalReserveUsd: a.total_reserve_in_usd ?? null,
        volume24hUsd: a.volume_usd?.h24 ?? null,
        topPoolAddresses,
      };
    }
  }

  return { tokens, traces };
}

export type TokenHolderEntry = {
  rank: number;
  address: string;
  label: string | null;
  amount: number | null;
  percentage: number;
};

const topHoldersSchema = z.object({
  data: z.object({
    attributes: z.object({
      holders: z
        .array(
          z
            .object({
              rank: z.number().optional(),
              address: z.string(),
              label: z.string().nullable().optional(),
              amount: numLike,
              percentage: numLike,
            })
            .passthrough(),
        )
        .default([]),
    }),
  }),
});

export async function fetchTokenTopHolders(
  address: string,
  holders = 20,
): Promise<{ holders: TokenHolderEntry[]; trace: ApiTrace }> {
  const mint = assertSolanaAddress(address, "mint");
  const count = Math.min(50, Math.max(1, Math.trunc(holders)));
  const sdkParams: Coingecko.Onchain.Networks.Tokens.TopHolderGetParams = {
    network: "solana",
    holders: String(count),
  };
  const { data, trace } = await cgSdkCall<Coingecko.Onchain.Networks.Tokens.TopHolderGetResponse>(
    `/onchain/networks/solana/tokens/${mint}/top_holders`,
    (sdk, reqOpts) => sdk.onchain.networks.tokens.topHolders.get(mint, sdkParams, reqOpts),
    {
      params: { holders: count },
      ttlMs: 120_000,
      source: "geckoterminal",
      plan: "Analyst+",
    },
  );
  const parsed = topHoldersSchema.parse(data);
  return {
    holders: parsed.data.attributes.holders.map((h, idx) => ({
      rank: h.rank ?? idx + 1,
      address: h.address,
      label: h.label ?? null,
      amount: h.amount ?? null,
      percentage: h.percentage ?? 0,
    })),
    trace,
  };
}

export type TokenPoolSummary = {
  address: string;
  name: string;
  dex: string | null;
  reserveUsd: number;
  volume24hUsd: number;
  baseTokenPriceUsd: number | null;
  poolCreatedAt: string | null;
};

const tokenPoolsSchema = z.object({
  data: z.array(
    z.object({
      id: z.string(),
      attributes: z
        .object({
          address: z.string(),
          name: z.string().default(""),
          reserve_in_usd: numLike,
          volume_usd: z.object({ h24: numLike }).optional(),
          base_token_price_usd: numLike,
          pool_created_at: z.string().nullable().optional(),
        })
        .passthrough(),
      relationships: z
        .object({
          dex: z.object({ data: z.object({ id: z.string() }).nullable().optional() }).optional(),
        })
        .optional(),
    }),
  ),
});

export async function fetchTokenTopPools(
  address: string,
): Promise<{ pools: TokenPoolSummary[]; trace: ApiTrace }> {
  const mint = assertSolanaAddress(address, "mint");
  const sdkParams: Coingecko.Onchain.Networks.Tokens.PoolGetParams = {
    network: "solana",
  };
  const { data, trace } = await cgSdkCall<Coingecko.Onchain.Networks.Tokens.PoolGetResponse>(
    `/onchain/networks/solana/tokens/${mint}/pools`,
    (sdk, reqOpts) => sdk.onchain.networks.tokens.pools.get(mint, sdkParams, reqOpts),
    {
      ttlMs: 60_000,
      source: "geckoterminal",
      plan: "All",
    },
  );
  const parsed = tokenPoolsSchema.parse(data);
  return {
    pools: parsed.data.map((p) => ({
      address: p.attributes.address,
      name: p.attributes.name,
      dex: p.relationships?.dex?.data?.id ?? null,
      reserveUsd: p.attributes.reserve_in_usd ?? 0,
      volume24hUsd: p.attributes.volume_usd?.h24 ?? 0,
      baseTokenPriceUsd: p.attributes.base_token_price_usd ?? null,
      poolCreatedAt: p.attributes.pool_created_at ?? null,
    })),
    trace,
  };
}

export async function fetchTokenTopTraders(
  address: string,
  traders = 20,
): Promise<{ data: Coingecko.Onchain.Networks.Tokens.TopTraderGetResponse; trace: ApiTrace }> {
  const mint = assertSolanaAddress(address, "mint");
  const count = Math.min(50, Math.max(1, Math.trunc(traders)));
  const sdkParams: Coingecko.Onchain.Networks.Tokens.TopTraderGetParams = {
    network_id: "solana",
    traders: String(count),
    sort: "realized_pnl_usd_desc",
  };
  return cgSdkCall<Coingecko.Onchain.Networks.Tokens.TopTraderGetResponse>(
    `/onchain/networks/solana/tokens/${mint}/top_traders`,
    (sdk, reqOpts) => sdk.onchain.networks.tokens.topTraders.get(mint, sdkParams, reqOpts),
    {
      params: { traders: count, sort: "realized_pnl_usd_desc" },
      ttlMs: 120_000,
      source: "geckoterminal",
      plan: "Analyst+",
    },
  );
}

export type MegafilterSort = NonNullable<
  Coingecko.Onchain.Pools.MegafilterGetParams["sort"]
>;

export async function fetchSolanaMegafilter(
  params: {
    reserveInUsdMin?: number;
    h24VolumeUsdMin?: number;
    poolCreatedHourMin?: number;
    txCountMin?: number;
    sort?: MegafilterSort;
    page?: number;
  } = {},
): Promise<{ data: Coingecko.Onchain.Pools.MegafilterGetResponse; trace: ApiTrace }> {
  const sdkParams: Coingecko.Onchain.Pools.MegafilterGetParams = {
    networks: "solana",
    checks: "good_gt_score",
    include: "base_token",
    reserve_in_usd_min: params.reserveInUsdMin ?? 25_000,
    h24_volume_usd_min: params.h24VolumeUsdMin ?? 25_000,
    pool_created_hour_min: params.poolCreatedHourMin ?? 24,
    tx_count_min: params.txCountMin ?? 100,
    sort: params.sort ?? "h24_volume_usd_desc",
    page: params.page ?? 1,
  };
  return cgSdkCall<Coingecko.Onchain.Pools.MegafilterGetResponse>(
    "/onchain/pools/megafilter",
    (sdk, reqOpts) => sdk.onchain.pools.megafilter.get(sdkParams, reqOpts),
    {
      params: {
        networks: sdkParams.networks,
        checks: sdkParams.checks,
        include: sdkParams.include,
        reserve_in_usd_min: sdkParams.reserve_in_usd_min,
        h24_volume_usd_min: sdkParams.h24_volume_usd_min,
        pool_created_hour_min: sdkParams.pool_created_hour_min,
        tx_count_min: sdkParams.tx_count_min,
        sort: sdkParams.sort,
        page: sdkParams.page,
      },
      ttlMs: 60_000,
      source: "geckoterminal",
      plan: "Analyst+",
    },
  );
}

export type OhlcvBar = {
  timestamp: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volumeUsd: number;
};

const ohlcvSchema = z.object({
  data: z.object({
    attributes: z.object({
      ohlcv_list: z.array(
        z.tuple([z.number(), z.number(), z.number(), z.number(), z.number(), z.number()]),
      ),
    }),
  }),
});

export async function fetchPoolOhlcv(
  poolAddress: string,
  timeframe: "day" | "hour" | "minute" = "day",
  opts: { aggregate?: number; limit?: number; beforeTimestamp?: number } = {},
): Promise<{ bars: OhlcvBar[]; trace: ApiTrace }> {
  const pool = assertSolanaAddress(poolAddress, "pool");
  const agg = String(opts.aggregate ?? 1);
  const lim = Math.min(1000, opts.limit ?? 180);
  const sdkParams: Coingecko.Onchain.Networks.Pools.OhlcvGetTimeframeParams = {
    network: "solana",
    pool_address: pool,
    aggregate: agg,
    limit: lim,
    ...(opts.beforeTimestamp !== undefined
      ? { before_timestamp: opts.beforeTimestamp }
      : {}),
  };
  const { data, trace } =
    await cgSdkCall<Coingecko.Onchain.Networks.Pools.OhlcvGetTimeframeResponse>(
      `/onchain/networks/solana/pools/${pool}/ohlcv/${timeframe}`,
      (sdk, reqOpts) =>
        sdk.onchain.networks.pools.ohlcv.getTimeframe(timeframe, sdkParams, reqOpts),
      {
        params: {
          aggregate: agg,
          limit: lim,
          before_timestamp: opts.beforeTimestamp,
        },
        ttlMs: 120_000,
        source: "geckoterminal",
        plan: "All",
      },
    );
  const parsed = ohlcvSchema.parse(data);
  const bars = parsed.data.attributes.ohlcv_list
    .map(([timestamp, open, high, low, close, volumeUsd]) => ({
      timestamp,
      open,
      high,
      low,
      close,
      volumeUsd,
    }))
    .sort((a, b) => a.timestamp - b.timestamp);
  return { bars, trace };
}

export async function fetchWalletBalances(
  wallet: string,
): Promise<{ data: Coingecko.Onchain.Wallets.BalanceGetResponse; trace: ApiTrace }> {
  const addr = assertSolanaAddress(wallet, "wallet");
  const sdkParams: Coingecko.Onchain.Wallets.BalanceGetParams = {
    networks: "solana",
  };
  return cgSdkCall<Coingecko.Onchain.Wallets.BalanceGetResponse>(
    `/onchain/wallets/${addr}/balances`,
    (sdk, reqOpts) => sdk.onchain.wallets.balances.get(addr, sdkParams, reqOpts),
    {
      params: { networks: "solana" },
      ttlMs: 30_000,
      source: "geckoterminal",
      plan: "Analyst+",
    },
  );
}

export async function fetchWalletPnl(
  wallet: string,
): Promise<{ data: Coingecko.Onchain.Wallets.PnlGetResponse; trace: ApiTrace }> {
  const addr = assertSolanaAddress(wallet, "wallet");
  const sdkParams: Coingecko.Onchain.Wallets.PnlGetParams = {
    networks: "solana",
    sort: "total_buy_usd_desc",
    per_page: 50,
  };
  return cgSdkCall<Coingecko.Onchain.Wallets.PnlGetResponse>(
    `/onchain/wallets/${addr}/pnl`,
    (sdk, reqOpts) => sdk.onchain.wallets.pnl.get(addr, sdkParams, reqOpts),
    {
      params: { networks: "solana", sort: "total_buy_usd_desc", per_page: 50 },
      ttlMs: 45_000,
      source: "geckoterminal",
      plan: "Analyst+",
    },
  );
}

export async function fetchWalletTrades(
  wallet: string,
): Promise<{ data: Coingecko.Onchain.Networks.Wallets.TradeGetResponse; trace: ApiTrace }> {
  const addr = assertSolanaAddress(wallet, "wallet");
  const sdkParams: Coingecko.Onchain.Networks.Wallets.TradeGetParams = {
    network: "solana",
  };
  return cgSdkCall<Coingecko.Onchain.Networks.Wallets.TradeGetResponse>(
    `/onchain/networks/solana/wallets/${addr}/trades`,
    (sdk, reqOpts) => sdk.onchain.networks.wallets.trades.get(addr, sdkParams, reqOpts),
    {
      ttlMs: 45_000,
      source: "geckoterminal",
      plan: "Analyst+",
    },
  );
}

export async function fetchRwaMarkets(): Promise<{
  data: Coingecko.Rwas.RwaGetMarketsResponse;
  trace: ApiTrace;
}> {
  const sdkParams: Coingecko.Rwas.RwaGetMarketsParams = {
    per_page: 100,
  };
  return cgSdkCall<Coingecko.Rwas.RwaGetMarketsResponse>(
    "/rwas/markets",
    (sdk, reqOpts) => sdk.rwas.getMarkets(sdkParams, reqOpts),
    {
      params: { per_page: 100 },
      ttlMs: 120_000,
      source: "coingecko",
      plan: "All",
    },
  );
}

export async function fetchRwaById(
  id: string,
): Promise<{ data: Coingecko.Rwas.RwaGetIDResponse; trace: ApiTrace }> {
  const safeId = assertCoinGeckoId(id);
  return cgSdkCall<Coingecko.Rwas.RwaGetIDResponse>(
    `/rwas/${safeId}`,
    (sdk, reqOpts) => sdk.rwas.getID(safeId, undefined, reqOpts),
    {
      ttlMs: 120_000,
      source: "coingecko",
      plan: "All",
    },
  );
}

export async function fetchRwaMarketChart(
  id: string,
  days = 90,
): Promise<{ data: Coingecko.Rwas.MarketChartGetResponse; trace: ApiTrace }> {
  const safeId = assertCoinGeckoId(id);
  const sdkParams: Coingecko.Rwas.MarketChartGetParams = {
    days: String(days),
  };
  return cgSdkCall<Coingecko.Rwas.MarketChartGetResponse>(
    `/rwas/${safeId}/market_chart`,
    (sdk, reqOpts) => sdk.rwas.marketChart.get(safeId, sdkParams, reqOpts),
    {
      params: { days },
      ttlMs: 300_000,
      source: "coingecko",
      plan: "All",
    },
  );
}

export async function fetchDerivativesUnderlyings(): Promise<{
  data: Coingecko.Derivatives.UnderlyingGetResponse;
  trace: ApiTrace;
}> {
  return cgSdkCall<Coingecko.Derivatives.UnderlyingGetResponse>(
    "/derivatives/underlyings",
    (sdk, reqOpts) => sdk.derivatives.underlyings.get(undefined, reqOpts),
    {
      ttlMs: 60_000,
      source: "coingecko",
      plan: "Analyst+",
    },
  );
}

export type OnchainCategoryRow = {
  id: string;
  name: string;
  description: string;
  h1VolChangePct: number;
  h6VolChangePct: number;
  h12VolChangePct: number;
  h24VolChangePct: number;
  reserveUsd: number;
  fdvUsd: number;
  h24VolumeUsd: number;
  h24TxCount: number;
};

const onchainCategoriesSchema = z.object({
  data: z.array(
    z.object({
      id: z.string(),
      attributes: z
        .object({
          name: z.string().default(""),
          description: z.string().nullable().optional(),
          volume_change_percentage: z
            .object({
              h1: numLike,
              h6: numLike,
              h12: numLike,
              h24: numLike,
            })
            .optional(),
          reserve_in_usd: numLike,
          fdv_usd: numLike,
          h24_volume_usd: numLike,
          h24_tx_count: z.number().nullable().optional(),
        })
        .passthrough(),
    }),
  ),
});

export type CategorySort =
  | "h6_volume_percentage_desc"
  | "h24_volume_usd_desc"
  | "h24_tx_count_desc"
  | "h1_volume_percentage_desc";

export async function fetchOnchainCategories(
  sort: CategorySort = "h6_volume_percentage_desc",
  page = 1,
): Promise<{ categories: OnchainCategoryRow[]; trace: ApiTrace }> {
  const safePage = Math.max(1, Math.trunc(page));
  const sdkParams: Coingecko.Onchain.CategoryGetParams = {
    sort,
    page: safePage,
  };
  const { data, trace } = await cgSdkCall<Coingecko.Onchain.CategoryGetResponse>(
    "/onchain/categories",
    (sdk, reqOpts) => sdk.onchain.categories.get(sdkParams, reqOpts),
    {
      params: { sort, page: safePage },
      ttlMs: 90_000,
      source: "geckoterminal",
      plan: "Analyst+",
    },
  );
  const parsed = onchainCategoriesSchema.parse(data);
  return {
    categories: parsed.data.map((row) => ({
      id: row.id,
      name: row.attributes.name || row.id,
      description: row.attributes.description ?? "",
      h1VolChangePct: row.attributes.volume_change_percentage?.h1 ?? 0,
      h6VolChangePct: row.attributes.volume_change_percentage?.h6 ?? 0,
      h12VolChangePct: row.attributes.volume_change_percentage?.h12 ?? 0,
      h24VolChangePct: row.attributes.volume_change_percentage?.h24 ?? 0,
      reserveUsd: row.attributes.reserve_in_usd ?? 0,
      fdvUsd: row.attributes.fdv_usd ?? 0,
      h24VolumeUsd: row.attributes.h24_volume_usd ?? 0,
      h24TxCount: row.attributes.h24_tx_count ?? 0,
    })),
    trace,
  };
}

export async function fetchCategoryPools(
  categoryId: string,
  opts: { page?: number; sort?: "h24_volume_usd_desc" | "h6_trending" | "h1_trending" } = {},
): Promise<{ data: Coingecko.Onchain.CategoryGetPoolsResponse; trace: ApiTrace }> {
  const safeId = assertCoinGeckoId(categoryId);
  const safePage = Math.max(1, Math.trunc(opts.page ?? 1));
  const sort = opts.sort ?? "h24_volume_usd_desc";
  const sdkParams: Coingecko.Onchain.CategoryGetPoolsParams = {
    include: "base_token,network",
    sort,
    page: safePage,
  };
  return cgSdkCall<Coingecko.Onchain.CategoryGetPoolsResponse>(
    `/onchain/categories/${safeId}/pools`,
    (sdk, reqOpts) => sdk.onchain.categories.getPools(safeId, sdkParams, reqOpts),
    {
      params: {
        include: "base_token,network",
        sort,
        page: safePage,
      },
      ttlMs: 60_000,
      source: "geckoterminal",
      plan: "Analyst+",
    },
  );
}

export async function fetchSolanaTrendingPools(
  page = 1,
): Promise<{
  data: Coingecko.Onchain.Networks.TrendingPoolGetNetworkResponse;
  trace: ApiTrace;
}> {
  const safePage = Math.max(1, Math.trunc(page));
  const sdkParams: Coingecko.Onchain.Networks.TrendingPoolGetNetworkParams = {
    include: "base_token",
    page: safePage,
  };
  return cgSdkCall<Coingecko.Onchain.Networks.TrendingPoolGetNetworkResponse>(
    "/onchain/networks/solana/trending_pools",
    (sdk, reqOpts) =>
      sdk.onchain.networks.trendingPools.getNetwork("solana", sdkParams, reqOpts),
    {
      params: { include: "base_token", page: safePage },
      ttlMs: 45_000,
      source: "geckoterminal",
      plan: "All",
    },
  );
}

export async function fetchSolanaNewPools(
  page = 1,
): Promise<{
  data: Coingecko.Onchain.Networks.NewPoolGetNetworkResponse;
  trace: ApiTrace;
}> {
  const safePage = Math.max(1, Math.trunc(page));
  const sdkParams: Coingecko.Onchain.Networks.NewPoolGetNetworkParams = {
    include: "base_token",
    page: safePage,
  };
  return cgSdkCall<Coingecko.Onchain.Networks.NewPoolGetNetworkResponse>(
    "/onchain/networks/solana/new_pools",
    (sdk, reqOpts) =>
      sdk.onchain.networks.newPools.getNetwork("solana", sdkParams, reqOpts),
    {
      params: { include: "base_token", page: safePage },
      ttlMs: 45_000,
      source: "geckoterminal",
      plan: "All",
    },
  );
}

export async function searchSolanaPools(
  query: string,
  page = 1,
): Promise<{ data: Coingecko.Onchain.Search.PoolGetResponse; trace: ApiTrace }> {
  const clean = query.trim().slice(0, 80);
  if (!clean) {
    throw new Error("Search query is empty");
  }
  const safePage = Math.max(1, Math.trunc(page));
  const sdkParams: Coingecko.Onchain.Search.PoolGetParams = {
    query: clean,
    network: "solana",
    include: "base_token",
    page: safePage,
  };
  return cgSdkCall<Coingecko.Onchain.Search.PoolGetResponse>(
    "/onchain/search/pools",
    (sdk, reqOpts) => sdk.onchain.search.pools.get(sdkParams, reqOpts),
    {
      params: {
        query: clean,
        network: "solana",
        include: "base_token",
        page: safePage,
      },
      ttlMs: 60_000,
      source: "geckoterminal",
      plan: "All",
    },
  );
}

export async function fetchCoinMarketChartById(
  coinId: string,
  days = 90,
): Promise<{ prices: Array<{ timestamp: number; close: number }>; trace: ApiTrace }> {
  const safeId = assertCoinGeckoId(coinId);
  const safeDays = Math.min(365, Math.max(1, Math.trunc(days)));
  const sdkParams: Coingecko.Coins.MarketChartGetParams = {
    vs_currency: "usd",
    days: String(safeDays),
  };
  const { data, trace } = await cgSdkCall<Coingecko.Coins.MarketChartGetResponse>(
    `/coins/${safeId}/market_chart`,
    (sdk, reqOpts) => sdk.coins.marketChart.get(safeId, sdkParams, reqOpts),
    {
      params: { vs_currency: "usd", days: safeDays },
      ttlMs: 300_000,
      source: "coingecko",
      plan: "All",
    },
  );
  const schema = z.object({
    prices: z.array(z.tuple([z.number(), z.number()])).default([]),
  });
  const parsed = schema.parse(data);
  return {
    prices: parsed.prices.map(([ms, close]) => ({
      timestamp: Math.floor(ms / 1000),
      close,
    })),
    trace,
  };
}

/**
 * Token-level aggregated OHLCV across ALL Solana pools (survives PumpSwap -> Raydium/Meteora migrations).
 */
export async function fetchTokenOhlcv(
  tokenAddress: string,
  timeframe: "day" | "hour" = "day",
  opts: { aggregate?: number; limit?: number; beforeTimestamp?: number } = {},
): Promise<{ bars: OhlcvBar[]; trace: ApiTrace }> {
  const safeMint = assertSolanaAddress(tokenAddress, "token address");
  const aggregate = opts.aggregate ?? 1;
  const limit = Math.min(1000, Math.max(10, opts.limit ?? 180));

  const sdkParams: Coingecko.Onchain.Networks.Tokens.OhlcvGetTimeframeParams = {
    network: "solana",
    token_address: safeMint,
    aggregate: String(aggregate),
    limit,
    currency: "usd",
    include_empty_intervals: false,
    include_inactive_source: true,
    before_timestamp: opts.beforeTimestamp,
  };

  const { data, trace } =
    await cgSdkCall<Coingecko.Onchain.Networks.Tokens.OhlcvGetTimeframeResponse>(
      `/onchain/networks/solana/tokens/${safeMint}/ohlcv/${timeframe}`,
      (sdk, reqOpts) =>
        sdk.onchain.networks.tokens.ohlcv.getTimeframe(timeframe, sdkParams, reqOpts),
      {
        params: {
          aggregate,
          limit,
          currency: "usd",
          include_inactive_source: true,
        },
        ttlMs: 300_000,
        source: "geckoterminal",
        plan: "Analyst+",
      },
    );

  const rawList = data.data?.attributes?.ohlcv_list ?? [];
  const bars: OhlcvBar[] = rawList
    .filter((row) => Array.isArray(row) && row.length >= 6)
    .map(([timestamp, open, high, low, close, volumeUsd]) => ({
      timestamp: Number(timestamp),
      open: Number(open),
      high: Number(high),
      low: Number(low),
      close: Number(close),
      volumeUsd: Number(volumeUsd),
    }))
    .filter((b) => Number.isFinite(b.timestamp) && Number.isFinite(b.close) && b.close > 0)
    .sort((a, b) => a.timestamp - b.timestamp);

  return { bars, trace };
}

export type PoolLiquidityFlowSummary = {
  poolAddress: string;
  addedUsd: number;
  removedUsd: number;
  netFlowUsd: number;
  addCount: number;
  removeCount: number;
  rugAlert: boolean;
  latestEventAt: string | null;
};

/**
 * LP Rug-Pull Detector: tracks recent add/remove liquidity events on a Solana pool.
 */
export async function fetchPoolLiquidityEvents(
  poolAddress: string,
  perPage = 15,
): Promise<{ summary: PoolLiquidityFlowSummary; trace: ApiTrace }> {
  const safePool = assertSolanaAddress(poolAddress, "pool address");
  const safePerPage = Math.min(50, Math.max(5, Math.trunc(perPage)));
  const sdkParams: Coingecko.Onchain.Networks.Pools.LiquidityEventGetParams = {
    network: "solana",
    per_page: safePerPage,
  };

  const { data, trace } =
    await cgSdkCall<Coingecko.Onchain.Networks.Pools.LiquidityEventGetResponse>(
      `/onchain/networks/solana/pools/${safePool}/liquidity_events`,
      (sdk, reqOpts) =>
        sdk.onchain.networks.pools.liquidityEvents.get(safePool, sdkParams, reqOpts),
      {
        params: { per_page: safePerPage },
        ttlMs: 90_000,
        source: "geckoterminal",
        plan: "Analyst+",
      },
    );

  let addedUsd = 0;
  let removedUsd = 0;
  let addCount = 0;
  let removeCount = 0;
  let latestEventAt: string | null = null;

  for (const ev of data.data ?? []) {
    const attrs = ev.attributes;
    if (!attrs) continue;
    if (!latestEventAt && attrs.block_timestamp) {
      latestEventAt = attrs.block_timestamp;
    }
    const vol = Number(attrs.volume_in_usd ?? 0);
    const cleanVol = Number.isFinite(vol) ? vol : 0;
    if (attrs.kind === "add") {
      addCount++;
      addedUsd += cleanVol;
    } else if (attrs.kind === "remove") {
      removeCount++;
      removedUsd += cleanVol;
    }
  }

  const netFlowUsd = Number((addedUsd - removedUsd).toFixed(2));
  const rugAlert =
    (removedUsd >= 50_000 && removedUsd > addedUsd * 2.5) ||
    (removeCount >= 4 && addCount === 0 && removedUsd >= 15_000);

  return {
    summary: {
      poolAddress: safePool,
      addedUsd: Number(addedUsd.toFixed(2)),
      removedUsd: Number(removedUsd.toFixed(2)),
      netFlowUsd,
      addCount,
      removeCount,
      rugAlert,
      latestEventAt,
    },
    trace,
  };
}

export type TokenHolderConviction = {
  mint: string;
  latestHolders: number | null;
  earliestHolders: number | null;
  changePct: number | null;
  conviction: "GROWING" | "STEADY" | "BLEEDING" | "UNKNOWN";
};

/**
 * Holder Conviction Curve: detects organic holder growth vs insider distribution over 7d/30d.
 */
export async function fetchTokenHoldersChart(
  tokenAddress: string,
  days: "7" | "30" | "max" = "7",
): Promise<{ conviction: TokenHolderConviction; trace: ApiTrace }> {
  const safeMint = assertSolanaAddress(tokenAddress, "token address");
  const sdkParams: Coingecko.Onchain.Networks.Tokens.HoldersChartGetParams = {
    network: "solana",
    days,
  };

  const { data, trace } =
    await cgSdkCall<Coingecko.Onchain.Networks.Tokens.HoldersChartGetResponse>(
      `/onchain/networks/solana/tokens/${safeMint}/holders_chart`,
      (sdk, reqOpts) =>
        sdk.onchain.networks.tokens.holdersChart.get(safeMint, sdkParams, reqOpts),
      {
        params: { days },
        ttlMs: 300_000,
        source: "geckoterminal",
        plan: "Analyst+",
      },
    );

  const pts = (data.data?.attributes?.token_holders_list ?? [])
    .map((row) => {
      const rawTs = row[0];
      const ts =
        typeof rawTs === "number"
          ? rawTs
          : Number.isFinite(Number(rawTs))
            ? Number(rawTs)
            : Date.parse(String(rawTs));
      return {
        ts,
        holders: Number(row[1]),
      };
    })
    .filter((p) => Number.isFinite(p.ts) && Number.isFinite(p.holders) && p.holders > 0)
    .sort((a, b) => a.ts - b.ts);

  if (pts.length < 2) {
    return {
      conviction: {
        mint: safeMint,
        latestHolders: pts[0]?.holders ?? null,
        earliestHolders: pts[0]?.holders ?? null,
        changePct: null,
        conviction: "UNKNOWN",
      },
      trace,
    };
  }

  const earliest = pts[0].holders;
  const latest = pts[pts.length - 1].holders;
  const changePct = Number((((latest - earliest) / earliest) * 100).toFixed(2));
  const conviction: TokenHolderConviction["conviction"] =
    changePct >= 2 ? "GROWING" : changePct <= -2 ? "BLEEDING" : "STEADY";

  return {
    conviction: {
      mint: safeMint,
      latestHolders: latest,
      earliestHolders: earliest,
      changePct,
      conviction,
    },
    trace,
  };
}

export type GlobalMarketSummary = {
  marketCapChange24hPct: number;
  solDominancePct: number;
  btcDominancePct: number;
  fearAndGreedValue: number | null;
  fearAndGreedSentiment: string | null;
  totalMarketCapUsd: number;
};

export async function fetchGlobalMarketData(): Promise<{
  global: GlobalMarketSummary;
  trace: ApiTrace;
}> {
  const { data, trace } = await cgSdkCall<Coingecko.Global.GlobalGetResponse>(
    "/global",
    (sdk, reqOpts) => sdk.global.get(reqOpts),
    {
      ttlMs: 90_000,
      source: "coingecko",
      plan: "All",
    },
  );

  const d = data.data;
  return {
    global: {
      marketCapChange24hPct: Number(d?.market_cap_change_percentage_24h_usd ?? 0),
      solDominancePct: Number(d?.market_cap_percentage?.sol ?? 0),
      btcDominancePct: Number(d?.market_cap_percentage?.btc ?? 0),
      fearAndGreedValue: d?.fear_and_greed_index?.value ?? null,
      fearAndGreedSentiment: d?.fear_and_greed_index?.sentiment ?? null,
      totalMarketCapUsd: Number(d?.total_market_cap?.usd ?? 0),
    },
    trace,
  };
}

export type FearAndGreedPoint = {
  timestamp: number;
  value: number;
  sentiment: string;
};

export async function fetchFearAndGreedChart(
  days: "1" | "7" | "14" | "30" = "7",
): Promise<{ points: FearAndGreedPoint[]; trace: ApiTrace }> {
  const sdkParams: Coingecko.Global.GlobalGetFearAndGreedChartParams = { days };
  const { data, trace } = await cgSdkCall<Coingecko.Global.GlobalGetFearAndGreedChartResponse>(
    "/global/fear_and_greed_chart",
    (sdk, reqOpts) => sdk.global.getFearAndGreedChart(sdkParams, reqOpts),
    {
      params: { days },
      ttlMs: 180_000,
      source: "coingecko",
      plan: "Analyst+",
    },
  );

  const points: FearAndGreedPoint[] = (data.fear_and_greed ?? [])
    .map((row) => ({
      timestamp: Number(row[0]),
      value: Number(row[1]),
      sentiment: String(row[2] ?? "neutral"),
    }))
    .filter((p) => Number.isFinite(p.timestamp) && Number.isFinite(p.value))
    .sort((a, b) => a.timestamp - b.timestamp);

  return { points, trace };
}

export type TrendingSearchCoin = {
  id: string;
  symbol: string;
  name: string;
  thumb: string;
  priceChange24hPct: number | null;
};

export async function fetchSearchTrending(): Promise<{
  coins: TrendingSearchCoin[];
  trace: ApiTrace;
}> {
  const sdkParams: Coingecko.Search.TrendingGetParams = { show_max: "coins" };
  const { data, trace } = await cgSdkCall<Coingecko.Search.TrendingGetResponse>(
    "/search/trending",
    (sdk, reqOpts) => sdk.search.trending.get(sdkParams, reqOpts),
    {
      params: { show_max: "coins" },
      ttlMs: 120_000,
      source: "coingecko",
      plan: "All",
    },
  );

  const coins: TrendingSearchCoin[] = (data.coins ?? []).slice(0, 8).map((c) => ({
    id: c.item.id,
    symbol: c.item.symbol,
    name: c.item.name,
    thumb: c.item.thumb,
    priceChange24hPct:
      typeof c.item.data?.price_change_percentage_24h?.usd === "number"
        ? Number(c.item.data.price_change_percentage_24h.usd.toFixed(2))
        : null,
  }));

  return { coins, trace };
}

export type CryptoNewsHeadline = {
  title: string;
  url: string;
  source: string;
  postedAt: string;
};

export async function fetchCryptoNews(
  perPage = 4,
): Promise<{ headlines: CryptoNewsHeadline[]; trace: ApiTrace }> {
  const safePerPage = Math.min(20, Math.max(1, Math.trunc(perPage)));
  const sdkParams: Coingecko.NewsGetParams = {
    language: "en",
    type: "news",
    per_page: safePerPage,
  };
  const { data, trace } = await cgSdkCall<Coingecko.NewsGetResponse>(
    "/news",
    (sdk, reqOpts) => sdk.news.get(sdkParams, reqOpts),
    {
      params: { language: "en", type: "news", per_page: safePerPage },
      ttlMs: 180_000,
      source: "coingecko",
      plan: "Analyst+",
    },
  );

  const headlines: CryptoNewsHeadline[] = (Array.isArray(data) ? data : [])
    .slice(0, safePerPage)
    .map((item) => ({
      title: item.title,
      url: item.url,
      source: item.source_name,
      postedAt: item.posted_at,
    }));

  return { headlines, trace };
}
