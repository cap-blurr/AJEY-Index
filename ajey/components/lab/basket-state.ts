import {
  computeBasketCapacityCap,
  computeDepthCapacityUsd,
  computeKMultiplier,
  computeWeights,
  effectiveN,
  type RiskVerdict,
  type WeightingRule,
} from "../../lib/coingecko/risk-engine.ts";
import { computeAtomicMintBudget, type TokenStandard } from "../../lib/coingecko/solana-mints.ts";

export type SleeveAsset = "GLDx" | "SGOVx" | "SPYx" | "SOL";

export type BasketDraftItem = {
  mint: string;
  symbol: string;
  name: string;
  imageUrl: string | null;
  standard: TokenStandard;
  decimals: number;
  priceUsd: number;
  priceChange24hPct?: number | null;
  marketCapUsd: number;
  liquidityUsd: number;
  volume24hUsd: number;
  primaryPoolAddress?: string;
  gtScore: number | null;
  lpAdjustedTop10Pct: number | null;
  holderChange7dPct?: number | null;
  holderConviction?: "GROWING" | "STEADY" | "BLEEDING" | "UNKNOWN" | null;
  lpRugAlert?: boolean;
  verdict: RiskVerdict;
};

export type BasketDraft = {
  name: string;
  ticker: string;
  metaTag: string;
  rule: WeightingRule;
  maxCapPct: number;
  sleeveAsset: SleeveAsset;
  sleevePct: number; // 0..40
  mintFeeBps: number; // 10..50 (creator default 30)
  streamingFeeBps: number; // 25..500 (default 200 = 2.00%/yr)
  items: BasketDraftItem[];
};

export const MAX_BASKET_CONSTITUENTS = 20;
export const MIN_BASKET_CONSTITUENTS = 5;
export const BASKET_STORAGE_KEY = "ajey-basket-tray-v2";

export const RECOMMENDED_DEFAULTS = {
  rule: "sqrt_mcap_capped" as WeightingRule,
  maxCapPct: 10,
  mintFeeBps: 25, // 0.25% Creator Trade Fee (you keep 60% = 0.15%)
  streamingFeeBps: 150, // 1.50%/yr Annual Streaming Fee (you keep 60% = 0.90%/yr)
};

export const DEFAULT_BASKET_DRAFT: BasketDraft = {
  name: "Solana Meta Index",
  ticker: "META",
  metaTag: "custom",
  rule: RECOMMENDED_DEFAULTS.rule,
  maxCapPct: RECOMMENDED_DEFAULTS.maxCapPct,
  sleeveAsset: "GLDx",
  sleevePct: 0,
  mintFeeBps: RECOMMENDED_DEFAULTS.mintFeeBps,
  streamingFeeBps: RECOMMENDED_DEFAULTS.streamingFeeBps,
  items: [],
};

export type BasketTelemetry = {
  constituentCount: number;
  meetsMinimumCount: boolean;
  splCount: number;
  token2022Count: number;
  atomicNormal: ReturnType<typeof computeAtomicMintBudget>;
  atomicRebalance: ReturnType<typeof computeAtomicMintBudget>;
  weightsByMint: Record<string, number>; // Meme weights scaled by (1 - sleevePct/100)
  effectiveCount: number;
  meetsMinEffectiveN: boolean;
  capacityCapUsd: number;
  bottleneck: { mint: string; symbol: string; impliedCapUsd: number } | null;
  k30Days: ReturnType<typeof computeKMultiplier>;
  k365Days: ReturnType<typeof computeKMultiplier>;
  creatorMintTakeBps: number;
  protocolMintTakeBps: number;
  allInUserEntryBps: number;
  rejectedCount: number;
  watchCount: number;
};

export function computeDraftTelemetry(draft: BasketDraft): BasketTelemetry {
  const n = draft.items.length;
  const sleeveFrac = Math.max(0, Math.min(0.4, draft.sleevePct / 100));
  const sleeveAddsSplSlot = sleeveFrac > 0 && draft.sleeveAsset !== "SOL" ? 1 : 0;

  const splCount =
    draft.items.filter((i) => i.standard !== "token-2022").length + sleeveAddsSplSlot;
  const token2022Count = draft.items.filter((i) => i.standard === "token-2022").length;

  const atomicNormal = computeAtomicMintBudget({
    splCount,
    token2022Count,
    includeSolRebalanceLeg: false,
  });
  const atomicRebalance = computeAtomicMintBudget({
    splCount,
    token2022Count,
    includeSolRebalanceLeg: true,
  });

  const rawWeights = computeWeights(
    draft.items.map((i) => ({
      mint: i.mint,
      mcap: i.marketCapUsd > 0 ? i.marketCapUsd : Math.max(1, i.liquidityUsd * 4),
    })),
    draft.rule,
    Math.max(0.05, Math.min(1, draft.maxCapPct / 100)),
  );

  const weightsByMint: Record<string, number> = {};
  const allPortfolioWeights: number[] = [];
  for (const w of rawWeights) {
    const scaled = w.weight * (1 - sleeveFrac);
    weightsByMint[w.mint] = scaled;
    if (scaled > 0) allPortfolioWeights.push(scaled);
  }
  if (sleeveFrac > 0) {
    allPortfolioWeights.push(sleeveFrac);
  }

  const effN = effectiveN(allPortfolioWeights);
  const capRes = computeBasketCapacityCap(
    draft.items.map((i) => ({
      mint: i.mint,
      symbol: i.symbol,
      weight: weightsByMint[i.mint] ?? 0,
      tokenBudgetUsd: computeDepthCapacityUsd(i.liquidityUsd, 0.02),
    })),
  );

  const annualRate = Math.max(0, Math.min(0.2, draft.streamingFeeBps / 10_000));
  const k30Days = computeKMultiplier(annualRate, 30);
  const k365Days = computeKMultiplier(annualRate, 365);

  // 60/40 creator split on basket fee; 50 bps zap fee stays 100% protocol/host.
  const creatorMintTakeBps = Number((draft.mintFeeBps * 0.6).toFixed(1));
  const protocolMintTakeBps = Number((50 + draft.mintFeeBps * 0.4).toFixed(1));
  const allInUserEntryBps = 50 + draft.mintFeeBps;

  return {
    constituentCount: n,
    meetsMinimumCount: n >= MIN_BASKET_CONSTITUENTS,
    splCount,
    token2022Count,
    atomicNormal,
    atomicRebalance,
    weightsByMint,
    effectiveCount: Number(effN.toFixed(2)),
    meetsMinEffectiveN: effN >= 4,
    capacityCapUsd: Number(capRes.maxBasketTvlUsd.toFixed(2)),
    bottleneck: capRes.bottleneck
      ? {
          mint: capRes.bottleneck.mint,
          symbol: capRes.bottleneck.symbol,
          impliedCapUsd: Number(capRes.bottleneck.impliedCapUsd.toFixed(2)),
        }
      : null,
    k30Days,
    k365Days,
    creatorMintTakeBps,
    protocolMintTakeBps,
    allInUserEntryBps,
    rejectedCount: draft.items.filter((i) => i.verdict === "REJECT").length,
    watchCount: draft.items.filter((i) => i.verdict === "WATCH" || i.verdict === "REDEEM_ONLY")
      .length,
  };
}

export function formatCompactUsd(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  const abs = Math.abs(value);
  const sign = value < 0 ? "-" : "";
  if (abs >= 1_000_000_000) return `${sign}$${(abs / 1_000_000_000).toFixed(2)}B`;
  if (abs >= 1_000_000) return `${sign}$${(abs / 1_000_000).toFixed(2)}M`;
  if (abs >= 1_000) return `${sign}$${(abs / 1_000).toFixed(1)}k`;
  return `${sign}$${abs.toFixed(2)}`;
}

export function formatTokenPrice(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value) || value <= 0) return "—";
  if (value >= 100) return `$${value.toFixed(2)}`;
  if (value >= 1) return `$${value.toFixed(4)}`;
  if (value >= 0.001) return `$${value.toFixed(6)}`;
  return `$${value.toExponential(2)}`;
}

export function cleanDraftSymbol(ticker: string, fallback = "META"): string {
  return (
    ticker
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, "")
      .slice(0, 10) || fallback
  );
}

export function shouldShowStagedDraftBanner(params: {
  draft: BasketDraft;
  connectedAddress: string;
  deployedBaskets: Array<{ creator: string; symbol: string; vaultReady?: boolean }>;
}): boolean {
  const tel = computeDraftTelemetry(params.draft);
  if (
    !tel.meetsMinimumCount ||
    !tel.meetsMinEffectiveN ||
    !tel.atomicNormal.fitsAtomicTx ||
    tel.rejectedCount > 0
  ) {
    return false;
  }
  if (params.connectedAddress) {
    const cleanSym = cleanDraftSymbol(params.draft.ticker, "META");
    const alreadyLive = params.deployedBaskets.some(
      (b) =>
        b.vaultReady !== false &&
        b.creator === params.connectedAddress &&
        b.symbol.trim().toUpperCase() === cleanSym,
    );
    if (alreadyLive) return false;
  }
  return true;
}

export function computeMaxBurnableSharesUi(rawShareBalance: string | bigint): string | null {
  try {
    const raw = BigInt(rawShareBalance || "0");
    if (raw < 1_000_000n) return null;
    const whole = raw / 1_000_000n;
    const frac = (raw % 1_000_000n).toString().padStart(6, "0").replace(/0+$/, "");
    return frac ? `${whole.toString()}.${frac}` : whole.toString();
  } catch {
    return null;
  }
}

export function findBasketByFocusQuery<
  T extends { id: string; address: string; symbol: string },
>(baskets: T[], query: string): T | undefined {
  const q = query.trim().toLowerCase();
  if (!q) return undefined;
  return (
    baskets.find((b) => b.address.toLowerCase() === q || b.id.toLowerCase() === q) ??
    baskets.find((b) => b.symbol.toLowerCase() === q)
  );
}

/**
 * Computes the exact cumulative clockwise rotation (degrees) so `winnerIndex`'s wedge
 * lands dead-center under the 12 o'clock top pointer after `fullSpins` full revolutions.
 */
export function computeSingleSpinRotation(
  prevRotationDeg: number,
  winnerIndex: number,
  sliceCount: number,
  fullSpins = 4,
): number {
  const safeCount = Math.max(1, Math.trunc(sliceCount));
  const safeIdx = ((Math.trunc(winnerIndex) % safeCount) + safeCount) % safeCount;
  const step = 360 / safeCount;
  const sliceCenterDeg = safeIdx * step + step / 2;
  const desiredMod = (360 - (sliceCenterDeg % 360)) % 360;
  const currentMod = ((prevRotationDeg % 360) + 360) % 360;
  const deltaToTarget = (desiredMod - currentMod + 360) % 360;
  return prevRotationDeg + fullSpins * 360 + deltaToTarget;
}

/**
 * Computes the shortest signed circular offset of `index` relative to `activeIndex`
 * on a ring of length `count` (e.g., -2, -1, 0, +1, +2 for coverflow slots).
 */
export function computeCoverflowOffset(
  index: number,
  activeIndex: number,
  count: number,
): number {
  if (count <= 1) return 0;
  const safeCount = Math.trunc(count);
  const safeActive = ((Math.trunc(activeIndex) % safeCount) + safeCount) % safeCount;
  const safeIndex = ((Math.trunc(index) % safeCount) + safeCount) % safeCount;
  let diff = safeIndex - safeActive;
  if (diff > safeCount / 2) diff -= safeCount;
  if (diff < -safeCount / 2) diff += safeCount;
  if (diff === -safeCount / 2) diff = safeCount / 2;
  return diff;
}
