export type MetaCategoryInput = {
  id: string;
  name: string;
  description: string;
  h1VolChangePct: number;
  h6VolChangePct: number;
  h12VolChangePct?: number;
  h24VolChangePct: number;
  reserveUsd: number;
  fdvUsd: number;
  h24VolumeUsd: number;
  h24TxCount: number;
};

export type ScoredMetaCategory = MetaCategoryInput & {
  heatScore: number;
  momentumLabel: "SURGING" | "ACTIVE" | "COOLING";
  liquidityGrade: "DEEP" | "MODERATE" | "THIN";
  computedBy: "AjeyMarkets";
};

// Base tokens that are quote/settlement/bridged-major/LST assets rather than meme/theme constituents.
export const EXCLUDED_BASE_MINTS = new Set([
  "So11111111111111111111111111111111111111112", // WSOL
  "11111111111111111111111111111111", // Native SOL
  "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", // USDC
  "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB", // USDT
  "2b1kV6DkPAnxd5ixfnxCpjxmKwqjjaYmCZfHsFu24GXo", // PYUSD
  "USDSwr9ApdHk5bvJKMjzff41FfuX8bSxdKcR81vTwcA", // USDS
  "7vfCXTUXx5WJV5JADk17DUJ4ksgau7utNKj4b963voxs", // WETH (Portal)
  "3NZ9JMVBmGAqocybic2c7LQCJScmgsAZ6vQqTDzcqmJh", // WBTC (Portal)
  "cbbtcf3aa214zXHbiAZQwf4122FBYbraNdFqgw4iMij", // cbBTC
  "mSoLzYCxHdYgdzU16g5QSh3i5K3z3KZK7ytfqcJm7So", // mSOL
  "J1toso1uCk3RLmjorhTtrVwY9HJ7X8V9yYac6Y7kGCPn", // JitoSOL
  "bSo13r4TkiE4KumL71LsHTPpL2euBYLFx6h9HP3piy1", // bSOL
  "jupSoLaHXQiZZTSfEWMTRRgpnyFm8f6sZdosWBjx93v", // jupSOL
]);
const EXCLUDED_BASE_SYMBOLS_RE =
  /^(W?ETH|W?BTC|CBBTC|TBTC|W?SOL|USDC|USDT|PYUSD|USDS|DAI|MSOL|JITOSOL|BSOL|JUPSOL|INF)$/i;

function clamp(n: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, n));
}

function safeNum(v: unknown, fallback = 0): number {
  if (typeof v === "number") return Number.isFinite(v) ? v : fallback;
  if (typeof v === "string" && v.trim() !== "") {
    const parsed = Number(v);
    return Number.isFinite(parsed) ? parsed : fallback;
  }
  return fallback;
}

export function computeMetaHeatScore(cat: MetaCategoryInput): ScoredMetaCategory {
  const h1 = Number.isFinite(cat.h1VolChangePct) ? cat.h1VolChangePct : 0;
  const h6 = Number.isFinite(cat.h6VolChangePct) ? cat.h6VolChangePct : 0;
  const reserve = Math.max(0, Number.isFinite(cat.reserveUsd) ? cat.reserveUsd : 0);
  const vol24 = Math.max(0, Number.isFinite(cat.h24VolumeUsd) ? cat.h24VolumeUsd : 0);
  const tx24 = Math.max(0, Number.isFinite(cat.h24TxCount) ? cat.h24TxCount : 0);

  // Surge component (0..42): log-scaled positive 6h & 1h volume acceleration
  const posSurge = Math.max(0, h6) * 0.7 + Math.max(0, h1) * 0.3;
  const surgePts = clamp(Math.log10(1 + posSurge) * 12, 0, 42);

  // Depth component (0..33): $25k -> ~11pts, $1M -> ~25pts, $50M+ -> 33pts
  const depthPts = reserve >= 10_000 ? clamp((Math.log10(reserve) - 4) * 9, 0, 33) : 0;

  // Activity component (0..25): combines 24h USD volume and tx count
  const volPts = vol24 >= 1_000 ? clamp((Math.log10(vol24) - 3) * 3.5, 0, 16) : 0;
  const txPts = tx24 > 0 ? clamp(Math.log10(1 + tx24) * 2.2, 0, 9) : 0;

  let raw = surgePts + depthPts + volPts + txPts;
  if (reserve < 35_000) raw *= 0.55;
  if (vol24 < 5_000) raw *= 0.65;

  const heatScore = Math.round(clamp(raw, 0, 100));
  const momentumLabel: ScoredMetaCategory["momentumLabel"] =
    h6 >= 25 || h1 >= 20 ? "SURGING" : h6 <= -25 && h1 < 0 ? "COOLING" : "ACTIVE";
  const liquidityGrade: ScoredMetaCategory["liquidityGrade"] =
    reserve >= 2_000_000 ? "DEEP" : reserve >= 150_000 ? "MODERATE" : "THIN";

  return {
    ...cat,
    heatScore,
    momentumLabel,
    liquidityGrade,
    computedBy: "AjeyMarkets",
  };
}

export type DiscoveredSolanaToken = {
  mint: string;
  symbol: string;
  name: string;
  imageUrl: string | null;
  decimals: number | null;
  coingeckoCoinId: string | null;
  primaryPoolAddress: string;
  dex: string | null;
  poolCreatedAt: string | null;
  priceUsd: number;
  marketCapUsd: number | null;
  fdvUsd: number | null;
  liquidityUsd: number;
  volume24hUsd: number;
  priceChange1hPct: number | null;
  priceChange6hPct: number | null;
  priceChange24hPct: number | null;
  buys1h: number;
  sells1h: number;
  buyers1h: number;
  sellers1h: number;
};

type RawPoolPayload = {
  data?: Array<{
    id?: string;
    attributes?: Record<string, unknown>;
    relationships?: {
      base_token?: { data?: { id?: string } | null };
      network?: { data?: { id?: string } | null };
      dex?: { data?: { id?: string } | null };
    };
  }>;
  included?: Array<{
    id?: string;
    type?: string;
    attributes?: Record<string, unknown>;
  }>;
};

export function extractDiscoveryTokensFromPoolPayload(
  payload: unknown,
): DiscoveredSolanaToken[] {
  if (!payload || typeof payload !== "object") return [];
  const raw = payload as RawPoolPayload;
  const rows = Array.isArray(raw.data) ? raw.data : [];
  const included = Array.isArray(raw.included) ? raw.included : [];

  const tokenMetaById = new Map<
    string,
    {
      mint: string;
      name: string;
      symbol: string;
      decimals: number | null;
      imageUrl: string | null;
      coingeckoCoinId: string | null;
    }
  >();

  for (const item of included) {
    if (item.type !== "token" || typeof item.id !== "string") continue;
    if (!item.id.startsWith("solana_")) continue;
    const a = item.attributes ?? {};
    const mint =
      typeof a.address === "string" && a.address.trim()
        ? a.address.trim()
        : item.id.slice("solana_".length);
    const imageUrl =
      typeof a.image_url === "string" && a.image_url.startsWith("https://")
        ? a.image_url
        : null;
    tokenMetaById.set(item.id, {
      mint,
      name: typeof a.name === "string" && a.name.trim() ? a.name.trim() : mint.slice(0, 6),
      symbol:
        typeof a.symbol === "string" && a.symbol.trim()
          ? a.symbol.trim()
          : mint.slice(0, 4).toUpperCase(),
      decimals: typeof a.decimals === "number" && Number.isInteger(a.decimals) ? a.decimals : null,
      imageUrl,
      coingeckoCoinId:
        typeof a.coingecko_coin_id === "string" && a.coingecko_coin_id.trim()
          ? a.coingecko_coin_id.trim()
          : null,
    });
  }

  const byMint = new Map<
    string,
    DiscoveredSolanaToken & { primaryPoolReserveUsd: number }
  >();

  for (const row of rows) {
    const id = typeof row.id === "string" ? row.id : "";
    const netId = row.relationships?.network?.data?.id;
    const isSolana = id.startsWith("solana_") || netId === "solana";
    if (!isSolana) continue;

    const baseId = row.relationships?.base_token?.data?.id ?? "";
    if (!baseId.startsWith("solana_")) continue;
    const mint = baseId.slice("solana_".length);
    if (!mint || EXCLUDED_BASE_MINTS.has(mint)) continue;

    const a = row.attributes ?? {};
    const poolAddress =
      typeof a.address === "string" && a.address.trim()
        ? a.address.trim()
        : id.replace(/^solana_/, "");
    const priceUsd = safeNum(a.base_token_price_usd, 0);
    if (priceUsd <= 0) continue;

    const reserveUsd = Math.max(0, safeNum(a.reserve_in_usd, 0));
    const volObj = (a.volume_usd ?? {}) as Record<string, unknown>;
    const volume24hUsd = Math.max(0, safeNum(volObj.h24, 0));
    const mcapUsd = a.market_cap_usd != null ? safeNum(a.market_cap_usd, 0) : null;
    const fdvUsd = a.fdv_usd != null ? safeNum(a.fdv_usd, 0) : null;

    const pctObj = (a.price_change_percentage ?? {}) as Record<string, unknown>;
    const txObj = (a.transactions ?? {}) as Record<string, Record<string, unknown> | undefined>;
    const h1Tx = txObj.h1 ?? txObj.m15 ?? {};

    const meta = tokenMetaById.get(baseId);
    const poolName = typeof a.name === "string" ? a.name : "";
    const fallbackSym = poolName.includes("/")
      ? poolName.split("/")[0].trim()
      : mint.slice(0, 5).toUpperCase();

    const resolvedSymbol = meta?.symbol ?? fallbackSym;
    if (EXCLUDED_BASE_SYMBOLS_RE.test(resolvedSymbol.trim())) continue;

    const existing = byMint.get(mint);
    if (!existing) {
      byMint.set(mint, {
        mint,
        symbol: resolvedSymbol,
        name: meta?.name ?? fallbackSym,
        imageUrl: meta?.imageUrl ?? null,
        decimals: meta?.decimals ?? null,
        coingeckoCoinId: meta?.coingeckoCoinId ?? null,
        primaryPoolAddress: poolAddress,
        dex: row.relationships?.dex?.data?.id ?? null,
        poolCreatedAt: typeof a.pool_created_at === "string" ? a.pool_created_at : null,
        priceUsd,
        marketCapUsd: mcapUsd && mcapUsd > 0 ? mcapUsd : fdvUsd && fdvUsd > 0 ? fdvUsd : null,
        fdvUsd: fdvUsd && fdvUsd > 0 ? fdvUsd : null,
        liquidityUsd: reserveUsd,
        volume24hUsd,
        priceChange1hPct: pctObj.h1 != null ? safeNum(pctObj.h1, 0) : null,
        priceChange6hPct: pctObj.h6 != null ? safeNum(pctObj.h6, 0) : null,
        priceChange24hPct: pctObj.h24 != null ? safeNum(pctObj.h24, 0) : null,
        buys1h: Math.max(0, Math.trunc(safeNum(h1Tx.buys, 0))),
        sells1h: Math.max(0, Math.trunc(safeNum(h1Tx.sells, 0))),
        buyers1h: Math.max(0, Math.trunc(safeNum(h1Tx.buyers, 0))),
        sellers1h: Math.max(0, Math.trunc(safeNum(h1Tx.sellers, 0))),
        primaryPoolReserveUsd: reserveUsd,
      });
    } else {
      existing.liquidityUsd += reserveUsd;
      existing.volume24hUsd += volume24hUsd;
      existing.buys1h += Math.max(0, Math.trunc(safeNum(h1Tx.buys, 0)));
      existing.sells1h += Math.max(0, Math.trunc(safeNum(h1Tx.sells, 0)));
      existing.buyers1h += Math.max(0, Math.trunc(safeNum(h1Tx.buyers, 0)));
      existing.sellers1h += Math.max(0, Math.trunc(safeNum(h1Tx.sellers, 0)));
      if (reserveUsd > existing.primaryPoolReserveUsd) {
        existing.primaryPoolReserveUsd = reserveUsd;
        existing.primaryPoolAddress = poolAddress;
        existing.dex = row.relationships?.dex?.data?.id ?? existing.dex;
        existing.priceUsd = priceUsd;
        existing.priceChange1hPct = pctObj.h1 != null ? safeNum(pctObj.h1, 0) : existing.priceChange1hPct;
        existing.priceChange6hPct = pctObj.h6 != null ? safeNum(pctObj.h6, 0) : existing.priceChange6hPct;
        existing.priceChange24hPct = pctObj.h24 != null ? safeNum(pctObj.h24, 0) : existing.priceChange24hPct;
      }
    }
  }

  return [...byMint.values()].map((item) => {
    const { primaryPoolReserveUsd, ...clean } = item;
    void primaryPoolReserveUsd;
    return clean;
  });
}

export type BacktestBarInput = {
  timestamp: number;
  close: number;
  high?: number;
  low?: number;
  volumeUsd?: number;
};

export type BacktestConstituentMeta = {
  symbol?: string;
  name?: string;
  imageUrl?: string | null;
  priceUsd?: number | null;
  priceChange24hPct?: number | null;
  marketCapUsd?: number | null;
  liquidityUsd?: number | null;
  volume24hUsd?: number | null;
};

export type BacktestConstituentSeries = {
  mint: string;
  symbol: string;
  name: string;
  imageUrl: string | null;
  weight: number;
  weightPct: number;
  startPriceUsd: number;
  endPriceUsd: number;
  periodHighUsd: number;
  periodLowUsd: number;
  periodDexVolumeUsd: number;
  priceChange24hPct: number | null;
  marketCapUsd: number | null;
  liquidityUsd: number | null;
  volume24hUsd: number | null;
  returnPct: number;
  annualizedVolPct: number;
  maxDrawdownPct: number;
  roiSeriesPct: number[];
};

export type BacktestPoint = {
  timestamp: number;
  date: string;
  basketNav: number;
  basketGrossNav: number;
  singleCoinMedianNav: number;
  benchmarkNav: number | null;
  kMultiplier: number;
};

export type BacktestSummary = {
  startTimestamp: number;
  endTimestamp: number;
  daysObserved: number;
  bucketSeconds: number;
  constituentCount: number;
  basketReturnPct: number;
  singleCoinMedianReturnPct: number;
  benchmarkReturnPct: number | null;
  annualizedVolPct: number;
  singleCoinMedianVolPct: number;
  volReductionPct: number;
  maxDrawdownPct: number;
  singleCoinMedianMaxDrawdownPct: number;
  kEnd: number;
  streamingFeeDragPct: number;
  zapRoundTripFeePct: number;
  totalPoolLiquidityUsd: number;
  total24hDexVolumeUsd: number;
  totalPeriodDexVolumeUsd: number;
  bestCoin: {
    mint: string;
    symbol: string;
    name: string;
    imageUrl: string | null;
    returnPct: number;
    maxDrawdownPct: number;
  } | null;
  worstCoin: {
    mint: string;
    symbol: string;
    name: string;
    imageUrl: string | null;
    returnPct: number;
    maxDrawdownPct: number;
  } | null;
  constituents: BacktestConstituentSeries[];
  points: BacktestPoint[];
  computedBy: "AjeyMarkets";
};

function median(values: number[]): number {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function computeSeriesVolAndDrawdown(
  navs: number[],
  periodsPerYear = 365,
): {
  annualizedVolPct: number;
  maxDrawdownPct: number;
} {
  if (navs.length < 2) {
    return { annualizedVolPct: 0, maxDrawdownPct: 0 };
  }
  const logReturns: number[] = [];
  let peak = navs[0];
  let maxDd = 0;

  for (let i = 1; i < navs.length; i++) {
    const prev = navs[i - 1];
    const curr = navs[i];
    if (prev > 0 && curr > 0) {
      logReturns.push(Math.log(curr / prev));
    }
    if (curr > peak) peak = curr;
    if (peak > 0) {
      const dd = (curr - peak) / peak;
      if (dd < maxDd) maxDd = dd;
    }
  }

  if (logReturns.length < 2) {
    return { annualizedVolPct: 0, maxDrawdownPct: Math.abs(maxDd) * 100 };
  }
  const mean = logReturns.reduce((s, r) => s + r, 0) / logReturns.length;
  const variance =
    logReturns.reduce((s, r) => s + (r - mean) * (r - mean), 0) / (logReturns.length - 1);
  const annualizedVolPct = Math.sqrt(Math.max(0, variance) * periodsPerYear) * 100;
  return {
    annualizedVolPct,
    maxDrawdownPct: Math.abs(maxDd) * 100,
  };
}

export function simulateBasketBacktest(args: {
  seriesByMint: Record<string, BacktestBarInput[]>;
  weightsByMint: Record<string, number>;
  metaByMint?: Record<string, BacktestConstituentMeta>;
  benchmarkSeries?: Array<{ timestamp: number; close: number }>;
  annualStreamingFeeRate?: number;
  zapEachWayFeeRate?: number;
  bucketSeconds?: number;
}): BacktestSummary | null {
  const annualFee = clamp(args.annualStreamingFeeRate ?? 0.02, 0, 0.25);
  const zapEachWay = clamp(args.zapEachWayFeeRate ?? 0.006, 0, 0.05);
  const bucketSec = Math.max(3_600, Math.trunc(args.bucketSeconds ?? 86_400));
  const periodsPerYear = 365 * (86_400 / bucketSec);

  const mints = Object.keys(args.weightsByMint).filter(
    (m) => args.weightsByMint[m] > 0 && (args.seriesByMint[m]?.length ?? 0) >= 2,
  );
  if (!mints.length) return null;

  const weightSum = mints.reduce((s, m) => s + args.weightsByMint[m], 0);
  if (weightSum <= 0) return null;

  const timeBuckets = new Set<number>();
  const normalizedByMint = new Map<string, Map<number, BacktestBarInput>>();

  for (const mint of mints) {
    const map = new Map<number, BacktestBarInput>();
    const sorted = [...args.seriesByMint[mint]].sort((a, b) => a.timestamp - b.timestamp);
    for (const bar of sorted) {
      if (bar.close > 0 && Number.isFinite(bar.close)) {
        const bTs = Math.floor(bar.timestamp / bucketSec) * bucketSec;
        const prev = map.get(bTs);
        map.set(bTs, {
          timestamp: bTs,
          close: bar.close,
          high: Math.max(bar.high ?? bar.close, prev?.high ?? bar.close),
          low: prev?.low != null ? Math.min(bar.low ?? bar.close, prev.low) : (bar.low ?? bar.close),
          volumeUsd: (prev?.volumeUsd ?? 0) + Math.max(0, bar.volumeUsd ?? 0),
        });
        timeBuckets.add(bTs);
      }
    }
    normalizedByMint.set(mint, map);
  }

  const sortedBuckets = [...timeBuckets].sort((a, b) => a - b);
  if (sortedBuckets.length < 2) return null;

  let startIdx = 0;
  for (let i = 0; i < sortedBuckets.length; i++) {
    const d = sortedBuckets[i];
    let coveredWeight = 0;
    for (const m of mints) {
      const firstKnown = [...(normalizedByMint.get(m)?.keys() ?? [])][0];
      if (firstKnown !== undefined && firstKnown <= d) {
        coveredWeight += args.weightsByMint[m] / weightSum;
      }
    }
    if (coveredWeight >= 0.6) {
      startIdx = i;
      break;
    }
  }

  const activeBuckets = sortedBuckets.slice(startIdx);
  if (activeBuckets.length < 2) return null;

  const BASE_NAV = 100;
  const unitsByMint = new Map<string, number>();
  const initialPriceByMint = new Map<string, number>();
  const activeMints: string[] = [];

  for (const m of mints) {
    const map = normalizedByMint.get(m)!;
    let initPrice: number | undefined;
    for (const d of activeBuckets) {
      const p = map.get(d)?.close;
      if (p !== undefined && p > 0) {
        initPrice = p;
        break;
      }
    }
    if (initPrice !== undefined && initPrice > 0) {
      activeMints.push(m);
      initialPriceByMint.set(m, initPrice);
    }
  }

  if (!activeMints.length) return null;
  const activeWeightSum = activeMints.reduce((s, m) => s + args.weightsByMint[m], 0);
  const normWeightByMint = new Map<string, number>();
  for (const m of activeMints) {
    const normW = args.weightsByMint[m] / activeWeightSum;
    normWeightByMint.set(m, normW);
    const initP = initialPriceByMint.get(m)!;
    unitsByMint.set(m, (BASE_NAV * normW) / initP);
  }

  const benchMap = new Map<number, number>();
  if (args.benchmarkSeries?.length) {
    for (const b of args.benchmarkSeries) {
      if (b.close > 0 && Number.isFinite(b.close)) {
        benchMap.set(Math.floor(b.timestamp / bucketSec) * bucketSec, b.close);
      }
    }
  }
  let benchInit: number | null = null;
  let lastBench: number | null = null;
  for (const d of activeBuckets) {
    const bp = benchMap.get(d);
    if (bp !== undefined) {
      benchInit = bp;
      lastBench = bp;
      break;
    }
  }

  const lastPriceByMint = new Map<string, number>();
  const highByMint = new Map<string, number>();
  const lowByMint = new Map<string, number>();
  const periodVolByMint = new Map<string, number>();
  for (const m of activeMints) {
    const initP = initialPriceByMint.get(m)!;
    lastPriceByMint.set(m, initP);
    highByMint.set(m, initP);
    lowByMint.set(m, initP);
    periodVolByMint.set(m, 0);
  }

  const perCoinNavHistory = new Map<string, number[]>();
  for (const m of activeMints) perCoinNavHistory.set(m, []);

  const points: BacktestPoint[] = [];
  const startTs = activeBuckets[0];

  for (const bTs of activeBuckets) {
    let grossNav = 0;
    const singleNavsToday: number[] = [];

    for (const m of activeMints) {
      const map = normalizedByMint.get(m)!;
      const obs = map.get(bTs);
      if (obs && obs.close > 0) {
        lastPriceByMint.set(m, obs.close);
        highByMint.set(m, Math.max(highByMint.get(m)!, obs.high ?? obs.close));
        lowByMint.set(m, Math.min(lowByMint.get(m)!, obs.low ?? obs.close));
        periodVolByMint.set(m, periodVolByMint.get(m)! + (obs.volumeUsd ?? 0));
      }
      const p = lastPriceByMint.get(m)!;
      const units = unitsByMint.get(m)!;
      grossNav += units * p;

      const coinNav = BASE_NAV * (p / initialPriceByMint.get(m)!);
      singleNavsToday.push(coinNav);
      perCoinNavHistory.get(m)!.push(coinNav);
    }

    const elapsedDays = Math.max(0, (bTs - startTs) / 86_400);
    const k = Math.pow(1 - annualFee, elapsedDays / 365);
    const netNav = grossNav * k;

    const bObs = benchMap.get(bTs);
    if (bObs !== undefined) lastBench = bObs;
    const benchmarkNav =
      benchInit !== null && lastBench !== null ? BASE_NAV * (lastBench / benchInit) : null;

    const iso = new Date(bTs * 1000).toISOString();
    const dateLabel =
      bucketSec < 86_400 ? `${iso.slice(5, 10)} ${iso.slice(11, 16)}` : iso.slice(0, 10);

    points.push({
      timestamp: bTs,
      date: dateLabel,
      basketNav: Number(netNav.toFixed(4)),
      basketGrossNav: Number(grossNav.toFixed(4)),
      singleCoinMedianNav: Number(median(singleNavsToday).toFixed(4)),
      benchmarkNav: benchmarkNav !== null ? Number(benchmarkNav.toFixed(4)) : null,
      kMultiplier: Number(k.toFixed(6)),
    });
  }

  const basketStats = computeSeriesVolAndDrawdown(
    points.map((p) => p.basketNav),
    periodsPerYear,
  );

  const constituents: BacktestConstituentSeries[] = activeMints
    .map((m) => {
      const navs = perCoinNavHistory.get(m)!;
      const st = computeSeriesVolAndDrawdown(navs, periodsPerYear);
      const roiSeriesPct = navs.map((nv) => Number((nv - BASE_NAV).toFixed(4)));
      const ret = roiSeriesPct[roiSeriesPct.length - 1] ?? 0;
      const meta = args.metaByMint?.[m];
      const normW = normWeightByMint.get(m) ?? 0;
      return {
        mint: m,
        symbol: meta?.symbol?.trim() || m.slice(0, 6).toUpperCase(),
        name: meta?.name?.trim() || meta?.symbol?.trim() || m.slice(0, 8),
        imageUrl: meta?.imageUrl ?? null,
        weight: normW,
        weightPct: Number((normW * 100).toFixed(2)),
        startPriceUsd: initialPriceByMint.get(m)!,
        endPriceUsd: lastPriceByMint.get(m)!,
        periodHighUsd: highByMint.get(m)!,
        periodLowUsd: lowByMint.get(m)!,
        periodDexVolumeUsd: Number((periodVolByMint.get(m) ?? 0).toFixed(2)),
        priceChange24hPct: meta?.priceChange24hPct ?? null,
        marketCapUsd: meta?.marketCapUsd ?? null,
        liquidityUsd: meta?.liquidityUsd ?? null,
        volume24hUsd: meta?.volume24hUsd ?? null,
        returnPct: Number(ret.toFixed(2)),
        annualizedVolPct: Number(st.annualizedVolPct.toFixed(2)),
        maxDrawdownPct: Number(st.maxDrawdownPct.toFixed(2)),
        roiSeriesPct,
      };
    })
    .sort((a, b) => b.returnPct - a.returnPct);

  const singleMedianRet = median(constituents.map((s) => s.returnPct));
  const singleMedianVol = median(constituents.map((s) => s.annualizedVolPct));
  const singleMedianDd = median(constituents.map((s) => s.maxDrawdownPct));

  const firstPt = points[0];
  const lastPt = points[points.length - 1];
  const basketReturnPct = ((lastPt.basketNav - BASE_NAV) / BASE_NAV) * 100;
  const benchmarkReturnPct =
    firstPt.benchmarkNav !== null && lastPt.benchmarkNav !== null
      ? ((lastPt.benchmarkNav - BASE_NAV) / BASE_NAV) * 100
      : null;

  const volReductionPct =
    singleMedianVol > 0
      ? ((singleMedianVol - basketStats.annualizedVolPct) / singleMedianVol) * 100
      : 0;

  const totalPoolLiquidityUsd = constituents.reduce((s, c) => s + (c.liquidityUsd ?? 0), 0);
  const total24hDexVolumeUsd = constituents.reduce((s, c) => s + (c.volume24hUsd ?? 0), 0);
  const totalPeriodDexVolumeUsd = constituents.reduce((s, c) => s + c.periodDexVolumeUsd, 0);

  const top = constituents[0] ?? null;
  const bottom = constituents.length > 1 ? constituents[constituents.length - 1] : top;

  return {
    startTimestamp: startTs,
    endTimestamp: lastPt.timestamp,
    daysObserved: Math.max(1, Math.round((lastPt.timestamp - startTs) / 86_400)),
    bucketSeconds: bucketSec,
    constituentCount: activeMints.length,
    basketReturnPct: Number(basketReturnPct.toFixed(2)),
    singleCoinMedianReturnPct: Number(singleMedianRet.toFixed(2)),
    benchmarkReturnPct: benchmarkReturnPct !== null ? Number(benchmarkReturnPct.toFixed(2)) : null,
    annualizedVolPct: Number(basketStats.annualizedVolPct.toFixed(2)),
    singleCoinMedianVolPct: Number(singleMedianVol.toFixed(2)),
    volReductionPct: Number(volReductionPct.toFixed(2)),
    maxDrawdownPct: Number(basketStats.maxDrawdownPct.toFixed(2)),
    singleCoinMedianMaxDrawdownPct: Number(singleMedianDd.toFixed(2)),
    kEnd: lastPt.kMultiplier,
    streamingFeeDragPct: Number(((1 - lastPt.kMultiplier) * 100).toFixed(3)),
    zapRoundTripFeePct: Number((zapEachWay * 2 * 100).toFixed(2)),
    totalPoolLiquidityUsd: Number(totalPoolLiquidityUsd.toFixed(2)),
    total24hDexVolumeUsd: Number(total24hDexVolumeUsd.toFixed(2)),
    totalPeriodDexVolumeUsd: Number(totalPeriodDexVolumeUsd.toFixed(2)),
    bestCoin: top
      ? {
          mint: top.mint,
          symbol: top.symbol,
          name: top.name,
          imageUrl: top.imageUrl,
          returnPct: top.returnPct,
          maxDrawdownPct: top.maxDrawdownPct,
        }
      : null,
    worstCoin: bottom
      ? {
          mint: bottom.mint,
          symbol: bottom.symbol,
          name: bottom.name,
          imageUrl: bottom.imageUrl,
          returnPct: bottom.returnPct,
          maxDrawdownPct: bottom.maxDrawdownPct,
        }
      : null,
    constituents,
    points,
    computedBy: "AjeyMarkets",
  };
}

export type RecomputedBacktestChartPoint = {
  timestamp: number;
  date: string;
  indexRoiPct: number;
  medianRoiPct: number;
  bestCoinRoiPct: number | null;
  worstCoinRoiPct: number | null;
  benchmarkRoiPct: number | null;
};

export type RecomputedBacktestView = {
  includedCount: number;
  totalCount: number;
  weightedIndexReturnPct: number;
  singleCoinMedianReturnPct: number;
  benchmarkReturnPct: number | null;
  annualizedVolPct: number;
  maxDrawdownPct: number;
  singleCoinMedianMaxDrawdownPct: number;
  volReductionPct: number;
  bestCoin: BacktestSummary["bestCoin"];
  worstCoin: BacktestSummary["worstCoin"];
  includedConstituents: BacktestConstituentSeries[];
  points: RecomputedBacktestChartPoint[];
};

export function recomputeBacktestView(
  summary: BacktestSummary,
  opts: { includeBestCoin: boolean; includeWorstCoin: boolean },
): RecomputedBacktestView {
  const all = summary.constituents ?? [];
  if (all.length === 0) {
    return {
      includedCount: 0,
      totalCount: 0,
      weightedIndexReturnPct: summary.basketReturnPct,
      singleCoinMedianReturnPct: summary.singleCoinMedianReturnPct,
      benchmarkReturnPct: summary.benchmarkReturnPct,
      annualizedVolPct: summary.annualizedVolPct,
      maxDrawdownPct: summary.maxDrawdownPct,
      singleCoinMedianMaxDrawdownPct: summary.singleCoinMedianMaxDrawdownPct,
      volReductionPct: summary.volReductionPct,
      bestCoin: summary.bestCoin,
      worstCoin: summary.worstCoin,
      includedConstituents: [],
      points: summary.points.map((p) => ({
        timestamp: p.timestamp,
        date: p.date,
        indexRoiPct: Number((p.basketNav - 100).toFixed(2)),
        medianRoiPct: Number((p.singleCoinMedianNav - 100).toFixed(2)),
        bestCoinRoiPct: null,
        worstCoinRoiPct: null,
        benchmarkRoiPct: p.benchmarkNav !== null ? Number((p.benchmarkNav - 100).toFixed(2)) : null,
      })),
    };
  }

  const best = all[0];
  const worst = all[all.length - 1];
  const excluded = new Set<string>();
  if (!opts.includeBestCoin && all.length > 1) {
    excluded.add(best.mint);
  }
  if (!opts.includeWorstCoin && all.length - excluded.size > 1) {
    excluded.add(worst.mint);
  }

  const included = all.filter((c) => !excluded.has(c.mint));
  const wSum = included.reduce((s, c) => s + (c.weight > 0 ? c.weight : 1 / included.length), 0) || 1;
  const normWeights = included.map((c) => (c.weight > 0 ? c.weight : 1 / included.length) / wSum);

  const navSeries: number[] = [];
  const points: RecomputedBacktestChartPoint[] = summary.points.map((pt, idx) => {
    let grossFactor = 0;
    const roisAtT: number[] = [];
    for (let j = 0; j < included.length; j++) {
      const cRoi = included[j].roiSeriesPct[idx] ?? 0;
      roisAtT.push(cRoi);
      grossFactor += normWeights[j] * (1 + cRoi / 100);
    }
    const netNav = 100 * grossFactor * pt.kMultiplier;
    navSeries.push(netNav);
    return {
      timestamp: pt.timestamp,
      date: pt.date,
      indexRoiPct: Number((netNav - 100).toFixed(2)),
      medianRoiPct: Number(median(roisAtT).toFixed(2)),
      bestCoinRoiPct: Number((best.roiSeriesPct[idx] ?? 0).toFixed(2)),
      worstCoinRoiPct: Number((worst.roiSeriesPct[idx] ?? 0).toFixed(2)),
      benchmarkRoiPct:
        pt.benchmarkNav !== null ? Number((pt.benchmarkNav - 100).toFixed(2)) : null,
    };
  });

  const bucketSec = summary.bucketSeconds || 86_400;
  const periodsPerYear = 365 * (86_400 / bucketSec);
  const st = computeSeriesVolAndDrawdown(navSeries, periodsPerYear);
  const medVol = median(included.map((c) => c.annualizedVolPct));
  const medDd = median(included.map((c) => c.maxDrawdownPct));
  const medRet = median(included.map((c) => c.returnPct));
  const lastIdxRoi = points[points.length - 1]?.indexRoiPct ?? 0;
  const volRed = medVol > 0 ? ((medVol - st.annualizedVolPct) / medVol) * 100 : 0;

  return {
    includedCount: included.length,
    totalCount: all.length,
    weightedIndexReturnPct: Number(lastIdxRoi.toFixed(2)),
    singleCoinMedianReturnPct: Number(medRet.toFixed(2)),
    benchmarkReturnPct: summary.benchmarkReturnPct,
    annualizedVolPct: Number(st.annualizedVolPct.toFixed(2)),
    maxDrawdownPct: Number(st.maxDrawdownPct.toFixed(2)),
    singleCoinMedianMaxDrawdownPct: Number(medDd.toFixed(2)),
    volReductionPct: Number(volRed.toFixed(2)),
    bestCoin: summary.bestCoin,
    worstCoin: summary.worstCoin,
    includedConstituents: included,
    points,
  };
}
