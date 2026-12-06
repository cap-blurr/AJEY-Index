import { z } from "zod";
import { cgFetch, type ApiTrace } from "./client.ts";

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
  const { data, trace } = await cgFetch<unknown>("/ping", {
    ttlMs: 15_000,
    source: "coingecko",
    plan: "All",
  });
  const parsed = pingSchema.parse(data);
  return { geckoSays: parsed.gecko_says, trace };
}

export async function fetchKeyUsage(): Promise<{ usage: KeyUsageSummary; trace: ApiTrace }> {
  const { data, trace } = await cgFetch<unknown>("/key", {
    ttlMs: 30_000,
    source: "coingecko",
    plan: "All",
  });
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
    const { data, trace } = await cgFetch<unknown>(
      `/onchain/simple/networks/solana/token_price/${joined}`,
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
  const { data, trace } = await cgFetch<unknown>(
    `/onchain/networks/solana/tokens/${mint}/info`,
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
    const { data, trace } = await cgFetch<unknown>(
      `/onchain/networks/solana/tokens/multi/${joined}`,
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
  const { data, trace } = await cgFetch<unknown>(
    `/onchain/networks/solana/tokens/${mint}/top_holders`,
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
  const { data, trace } = await cgFetch<unknown>(
    `/onchain/networks/solana/tokens/${mint}/pools`,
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
): Promise<{ data: unknown; trace: ApiTrace }> {
  const mint = assertSolanaAddress(address, "mint");
  return cgFetch<unknown>(`/onchain/networks/solana/tokens/${mint}/top_traders`, {
    params: { traders: Math.min(50, Math.max(1, Math.trunc(traders))), sort: "realized_pnl_usd_desc" },
    ttlMs: 120_000,
    source: "geckoterminal",
    plan: "Analyst+",
  });
}

export async function fetchSolanaMegafilter(params: {
  reserveInUsdMin?: number;
  h24VolumeUsdMin?: number;
  poolCreatedHourMin?: number;
  txCountMin?: number;
  sort?: string;
  page?: number;
} = {}): Promise<{ data: unknown; trace: ApiTrace }> {
  return cgFetch<unknown>("/onchain/pools/megafilter", {
    params: {
      networks: "solana",
      checks: "good_gt_score",
      include: "base_token",
      reserve_in_usd_min: params.reserveInUsdMin ?? 25_000,
      h24_volume_usd_min: params.h24VolumeUsdMin ?? 25_000,
      pool_created_hour_min: params.poolCreatedHourMin ?? 24,
      tx_count_min: params.txCountMin ?? 100,
      sort: params.sort ?? "h24_volume_usd_desc",
      page: params.page ?? 1,
    },
    ttlMs: 60_000,
    source: "geckoterminal",
    plan: "Analyst+",
  });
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
      ohlcv_list: z.array(z.tuple([z.number(), z.number(), z.number(), z.number(), z.number(), z.number()])),
    }),
  }),
});

export async function fetchPoolOhlcv(
  poolAddress: string,
  timeframe: "day" | "hour" | "minute" = "day",
  opts: { aggregate?: number; limit?: number; beforeTimestamp?: number } = {},
): Promise<{ bars: OhlcvBar[]; trace: ApiTrace }> {
  const pool = assertSolanaAddress(poolAddress, "pool");
  const { data, trace } = await cgFetch<unknown>(
    `/onchain/networks/solana/pools/${pool}/ohlcv/${timeframe}`,
    {
      params: {
        aggregate: opts.aggregate ?? 1,
        limit: Math.min(1000, opts.limit ?? 180),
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

export async function fetchWalletBalances(wallet: string): Promise<{ data: unknown; trace: ApiTrace }> {
  const addr = assertSolanaAddress(wallet, "wallet");
  return cgFetch<unknown>(`/onchain/wallets/${addr}/balances`, {
    params: { networks: "solana" },
    ttlMs: 30_000,
    source: "geckoterminal",
    plan: "Analyst+",
  });
}

export async function fetchWalletPnl(wallet: string): Promise<{ data: unknown; trace: ApiTrace }> {
  const addr = assertSolanaAddress(wallet, "wallet");
  return cgFetch<unknown>(`/onchain/wallets/${addr}/pnl`, {
    params: { networks: "solana", sort: "total_buy_usd_desc", per_page: 50 },
    ttlMs: 45_000,
    source: "geckoterminal",
    plan: "Analyst+",
  });
}

export async function fetchWalletTrades(wallet: string): Promise<{ data: unknown; trace: ApiTrace }> {
  const addr = assertSolanaAddress(wallet, "wallet");
  return cgFetch<unknown>(`/onchain/networks/solana/wallets/${addr}/trades`, {
    ttlMs: 45_000,
    source: "geckoterminal",
    plan: "Analyst+",
  });
}

export async function fetchRwaMarkets(): Promise<{ data: unknown; trace: ApiTrace }> {
  return cgFetch<unknown>("/rwas/markets", {
    params: { vs_currency: "usd", per_page: 100 },
    ttlMs: 120_000,
    source: "coingecko",
    plan: "All",
  });
}

export async function fetchRwaById(id: string): Promise<{ data: unknown; trace: ApiTrace }> {
  const safeId = assertCoinGeckoId(id);
  return cgFetch<unknown>(`/rwas/${safeId}`, {
    ttlMs: 120_000,
    source: "coingecko",
    plan: "All",
  });
}

export async function fetchRwaMarketChart(
  id: string,
  days = 90,
): Promise<{ data: unknown; trace: ApiTrace }> {
  const safeId = assertCoinGeckoId(id);
  return cgFetch<unknown>(`/rwas/${safeId}/market_chart`, {
    params: { vs_currency: "usd", days },
    ttlMs: 300_000,
    source: "coingecko",
    plan: "All",
  });
}

export async function fetchDerivativesUnderlyings(): Promise<{ data: unknown; trace: ApiTrace }> {
  return cgFetch<unknown>("/derivatives/underlyings", {
    ttlMs: 60_000,
    source: "coingecko",
    plan: "Analyst+",
  });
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
  const { data, trace } = await cgFetch<unknown>("/onchain/categories", {
    params: { sort, page: Math.max(1, Math.trunc(page)) },
    ttlMs: 90_000,
    source: "geckoterminal",
    plan: "Analyst+",
  });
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
): Promise<{ data: unknown; trace: ApiTrace }> {
  const safeId = assertCoinGeckoId(categoryId);
  return cgFetch<unknown>(`/onchain/categories/${safeId}/pools`, {
    params: {
      include: "base_token,network",
      sort: opts.sort ?? "h24_volume_usd_desc",
      page: Math.max(1, Math.trunc(opts.page ?? 1)),
    },
    ttlMs: 60_000,
    source: "geckoterminal",
    plan: "Analyst+",
  });
}

export async function fetchSolanaTrendingPools(
  page = 1,
): Promise<{ data: unknown; trace: ApiTrace }> {
  return cgFetch<unknown>("/onchain/networks/solana/trending_pools", {
    params: { include: "base_token", page: Math.max(1, Math.trunc(page)) },
    ttlMs: 45_000,
    source: "geckoterminal",
    plan: "All",
  });
}

export async function fetchSolanaNewPools(
  page = 1,
): Promise<{ data: unknown; trace: ApiTrace }> {
  return cgFetch<unknown>("/onchain/networks/solana/new_pools", {
    params: { include: "base_token", page: Math.max(1, Math.trunc(page)) },
    ttlMs: 45_000,
    source: "geckoterminal",
    plan: "All",
  });
}

export async function searchSolanaPools(
  query: string,
  page = 1,
): Promise<{ data: unknown; trace: ApiTrace }> {
  const clean = query.trim().slice(0, 80);
  if (!clean) {
    throw new Error("Search query is empty");
  }
  return cgFetch<unknown>("/onchain/search/pools", {
    params: {
      query: clean,
      network: "solana",
      include: "base_token",
      page: Math.max(1, Math.trunc(page)),
    },
    ttlMs: 60_000,
    source: "geckoterminal",
    plan: "All",
  });
}

export async function fetchCoinMarketChartById(
  coinId: string,
  days = 90,
): Promise<{ prices: Array<{ timestamp: number; close: number }>; trace: ApiTrace }> {
  const safeId = assertCoinGeckoId(coinId);
  const { data, trace } = await cgFetch<unknown>(`/coins/${safeId}/market_chart`, {
    params: { vs_currency: "usd", days: Math.min(365, Math.max(1, Math.trunc(days))) },
    ttlMs: 300_000,
    source: "coingecko",
    plan: "All",
  });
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

