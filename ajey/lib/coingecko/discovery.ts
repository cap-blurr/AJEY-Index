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
  points: BacktestPoint[];
  computedBy: "AjeyMarkets";
};

function median(values: number[]): number {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function computeSeriesVolAndDrawdown(navs: number[]): {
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
  const annualizedVolPct = Math.sqrt(Math.max(0, variance) * 365) * 100;
  return {
    annualizedVolPct,
    maxDrawdownPct: Math.abs(maxDd) * 100,
  };
}

export function simulateBasketBacktest(args: {
  seriesByMint: Record<string, Array<{ timestamp: number; close: number }>>;
  weightsByMint: Record<string, number>;
  benchmarkSeries?: Array<{ timestamp: number; close: number }>;
  annualStreamingFeeRate?: number;
  zapEachWayFeeRate?: number;
}): BacktestSummary | null {
  const annualFee = clamp(args.annualStreamingFeeRate ?? 0.02, 0, 0.25);
  const zapEachWay = clamp(args.zapEachWayFeeRate ?? 0.006, 0, 0.05);

  const mints = Object.keys(args.weightsByMint).filter(
    (m) => args.weightsByMint[m] > 0 && (args.seriesByMint[m]?.length ?? 0) >= 2,
  );
  if (!mints.length) return null;

  // Normalize weights across available series so partial series never inflate >100%.
  const weightSum = mints.reduce((s, m) => s + args.weightsByMint[m], 0);
  if (weightSum <= 0) return null;

  // Normalize timestamps to UTC day buckets (seconds).
  const dayBuckets = new Set<number>();
  const normalizedByMint = new Map<string, Map<number, number>>();

  for (const mint of mints) {
    const map = new Map<number, number>();
    const sorted = [...args.seriesByMint[mint]].sort((a, b) => a.timestamp - b.timestamp);
    for (const bar of sorted) {
      if (bar.close > 0 && Number.isFinite(bar.close)) {
        const dayTs = Math.floor(bar.timestamp / 86_400) * 86_400;
        map.set(dayTs, bar.close);
        dayBuckets.add(dayTs);
      }
    }
    normalizedByMint.set(mint, map);
  }

  const sortedDays = [...dayBuckets].sort((a, b) => a - b);
  if (sortedDays.length < 2) return null;

  // Start on the earliest day where at least 60% of weighted constituents have launched/traded,
  // or fallback to the first day with >=1 constituent, then hold fixed units without dropping faded coins.
  let startIdx = 0;
  for (let i = 0; i < sortedDays.length; i++) {
    const d = sortedDays[i];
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

  const activeDays = sortedDays.slice(startIdx);
  if (activeDays.length < 2) return null;

  // Establish initial prices (first available price on or after start day) and fixed token units for $100 base NAV.
  const BASE_NAV = 100;
  const unitsByMint = new Map<string, number>();
  const initialPriceByMint = new Map<string, number>();
  const activeMints: string[] = [];

  for (const m of mints) {
    const map = normalizedByMint.get(m)!;
    let initPrice: number | undefined;
    for (const d of activeDays) {
      const p = map.get(d);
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
  for (const m of activeMints) {
    const normW = args.weightsByMint[m] / activeWeightSum;
    const initP = initialPriceByMint.get(m)!;
    unitsByMint.set(m, (BASE_NAV * normW) / initP);
  }

  // Benchmark map (optional, e.g. SOL)
  const benchMap = new Map<number, number>();
  if (args.benchmarkSeries?.length) {
    for (const b of args.benchmarkSeries) {
      if (b.close > 0 && Number.isFinite(b.close)) {
        benchMap.set(Math.floor(b.timestamp / 86_400) * 86_400, b.close);
      }
    }
  }
  let benchInit: number | null = null;
  let lastBench: number | null = null;
  for (const d of activeDays) {
    const bp = benchMap.get(d);
    if (bp !== undefined) {
      benchInit = bp;
      lastBench = bp;
      break;
    }
  }

  const lastPriceByMint = new Map<string, number>();
  for (const m of activeMints) {
    lastPriceByMint.set(m, initialPriceByMint.get(m)!);
  }

  const perCoinNavHistory = new Map<string, number[]>();
  for (const m of activeMints) perCoinNavHistory.set(m, []);

  const points: BacktestPoint[] = [];
  const startTs = activeDays[0];

  for (const dayTs of activeDays) {
    let grossNav = 0;
    const singleNavsToday: number[] = [];

    for (const m of activeMints) {
      const map = normalizedByMint.get(m)!;
      const observed = map.get(dayTs);
      if (observed !== undefined && observed > 0) {
        lastPriceByMint.set(m, observed);
      }
      const p = lastPriceByMint.get(m)!;
      const units = unitsByMint.get(m)!;
      grossNav += units * p;

      const coinNav = BASE_NAV * (p / initialPriceByMint.get(m)!);
      singleNavsToday.push(coinNav);
      perCoinNavHistory.get(m)!.push(coinNav);
    }

    const elapsedDays = Math.max(0, (dayTs - startTs) / 86_400);
    const k = Math.pow(1 - annualFee, elapsedDays / 365);
    const netNav = grossNav * k;

    const bObs = benchMap.get(dayTs);
    if (bObs !== undefined) lastBench = bObs;
    const benchmarkNav =
      benchInit !== null && lastBench !== null ? BASE_NAV * (lastBench / benchInit) : null;

    points.push({
      timestamp: dayTs,
      date: new Date(dayTs * 1000).toISOString().slice(0, 10),
      basketNav: Number(netNav.toFixed(4)),
      basketGrossNav: Number(grossNav.toFixed(4)),
      singleCoinMedianNav: Number(median(singleNavsToday).toFixed(4)),
      benchmarkNav: benchmarkNav !== null ? Number(benchmarkNav.toFixed(4)) : null,
      kMultiplier: Number(k.toFixed(6)),
    });
  }

  const basketStats = computeSeriesVolAndDrawdown(points.map((p) => p.basketNav));
  const perCoinStats = activeMints.map((m) => {
    const navs = perCoinNavHistory.get(m)!;
    const st = computeSeriesVolAndDrawdown(navs);
    const ret = ((navs[navs.length - 1] - BASE_NAV) / BASE_NAV) * 100;
    return { ret, vol: st.annualizedVolPct, dd: st.maxDrawdownPct };
  });

  const singleMedianRet = median(perCoinStats.map((s) => s.ret));
  const singleMedianVol = median(perCoinStats.map((s) => s.vol));
  const singleMedianDd = median(perCoinStats.map((s) => s.dd));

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

  return {
    startTimestamp: startTs,
    endTimestamp: lastPt.timestamp,
    daysObserved: Math.max(1, Math.round((lastPt.timestamp - startTs) / 86_400)),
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
    points,
    computedBy: "AjeyMarkets",
  };
}
