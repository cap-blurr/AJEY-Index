export type WeightingRule = "equal" | "mcap" | "sqrt_mcap_capped";
export type RiskVerdict = "ADMIT" | "WATCH" | "REJECT" | "REDEEM_ONLY";

export function effectiveN(weights: number[]): number {
  const valid = weights.filter((w) => Number.isFinite(w) && w > 0);
  if (!valid.length) return 0;
  const sum = valid.reduce((acc, w) => acc + w, 0);
  if (sum <= 0) return 0;
  const hhi = valid.reduce((acc, w) => {
    const nw = w / sum;
    return acc + nw * nw;
  }, 0);
  return hhi > 0 ? 1 / hhi : 0;
}

export type WeightedMint = {
  mint: string;
  weight: number;
};

export function computeWeights(
  items: Array<{ mint: string; mcap: number }>,
  rule: WeightingRule,
  maxCap = 0.1,
): WeightedMint[] {
  if (!items.length) return [];
  const n = items.length;

  if (rule === "equal") {
    const w = 1 / n;
    return items.map((item) => ({ mint: item.mint, weight: w }));
  }

  const positiveScores = items.map((item) => {
    const safeMcap = Number.isFinite(item.mcap) && item.mcap > 0 ? item.mcap : 0;
    return rule === "sqrt_mcap_capped" ? Math.sqrt(safeMcap) : safeMcap;
  });

  const totalScore = positiveScores.reduce((acc, s) => acc + s, 0);
  if (totalScore <= 0) {
    const w = 1 / n;
    return items.map((item) => ({ mint: item.mint, weight: w }));
  }

  if (rule === "mcap") {
    return items.map((item, idx) => ({
      mint: item.mint,
      weight: positiveScores[idx] / totalScore,
    }));
  }

  // Iterative water-filling cap: when n * maxCap < 1 (e.g. 5-9 coins with a 10% default cap),
  // setting effectiveCap = 1/n would collapse every weight to flat equal weight (1/n).
  // Granting 1.4/n headroom (bounded at 35%) preserves genuine sqrt(MCap) dispersion while still capping whales.
  const effectiveCap =
    n * maxCap >= 1 ? maxCap : Math.min(0.35, Math.max(maxCap, 1.4 / n));
  const weights = positiveScores.map((s) => s / totalScore);
  const locked = new Array<boolean>(n).fill(false);

  for (let iter = 0; iter < n + 2; iter++) {
    let excess = 0;
    let unlockedSum = 0;
    let changed = false;

    for (let i = 0; i < n; i++) {
      if (!locked[i] && weights[i] > effectiveCap) {
        excess += weights[i] - effectiveCap;
        weights[i] = effectiveCap;
        locked[i] = true;
        changed = true;
      } else if (!locked[i]) {
        unlockedSum += weights[i];
      }
    }

    if (!changed || excess <= 1e-12 || unlockedSum <= 0) {
      break;
    }

    for (let i = 0; i < n; i++) {
      if (!locked[i]) {
        weights[i] += excess * (weights[i] / unlockedSum);
      }
    }
  }

  // Final normalization pass to guarantee sum === 1 within floating tolerance.
  const finalSum = weights.reduce((acc, w) => acc + w, 0);
  return items.map((item, idx) => ({
    mint: item.mint,
    weight: finalSum > 0 ? weights[idx] / finalSum : 1 / n,
  }));
}

const LP_OR_SYSTEM_LABEL_RE =
  /\b(raydium|meteora|orca|pumpswap|pump\.fun|whirlpool|dlmm|clmm|amm|pool|liquidity|vault|burn|escrow|lock|bonding)\b/i;

export function lpAdjustedTop10Share(
  holders: Array<{ address: string; percentage: number; label?: string | null }>,
  knownPoolAddresses: Set<string> = new Set(),
): {
  rawTop10Pct: number;
  lpAdjustedTop10Pct: number;
  excludedPoolHolders: number;
} {
  const rawTop10Pct = holders
    .slice(0, 10)
    .reduce((acc, h) => acc + (Number.isFinite(h.percentage) ? h.percentage : 0), 0);

  let excludedPoolHolders = 0;
  const nonPool: number[] = [];

  for (const h of holders) {
    const isPoolAddress = knownPoolAddresses.has(h.address);
    const isPoolLabel = Boolean(h.label && LP_OR_SYSTEM_LABEL_RE.test(h.label));
    if (isPoolAddress || isPoolLabel) {
      excludedPoolHolders++;
    } else if (Number.isFinite(h.percentage) && h.percentage >= 0) {
      nonPool.push(h.percentage);
    }
  }

  const lpAdjustedTop10Pct = nonPool.slice(0, 10).reduce((acc, p) => acc + p, 0);
  return {
    rawTop10Pct: Number(rawTop10Pct.toFixed(4)),
    lpAdjustedTop10Pct: Number(lpAdjustedTop10Pct.toFixed(4)),
    excludedPoolHolders,
  };
}

export function computeDepthCapacityUsd(
  totalPoolLiquidityUsd: number,
  depthFraction = 0.02,
): number {
  if (!Number.isFinite(totalPoolLiquidityUsd) || totalPoolLiquidityUsd <= 0) return 0;
  if (!Number.isFinite(depthFraction) || depthFraction <= 0) return 0;
  return totalPoolLiquidityUsd * depthFraction;
}

export function computeBasketCapacityCap(
  constituents: Array<{
    mint: string;
    symbol: string;
    weight: number;
    tokenBudgetUsd: number;
  }>,
): {
  maxBasketTvlUsd: number;
  bottleneck: { mint: string; symbol: string; impliedCapUsd: number } | null;
} {
  let maxBasketTvlUsd = Infinity;
  let bottleneck: { mint: string; symbol: string; impliedCapUsd: number } | null = null;

  for (const c of constituents) {
    if (!Number.isFinite(c.weight) || c.weight <= 0) continue;
    const budget = Number.isFinite(c.tokenBudgetUsd) && c.tokenBudgetUsd >= 0 ? c.tokenBudgetUsd : 0;
    const impliedCapUsd = budget / c.weight;
    if (impliedCapUsd < maxBasketTvlUsd) {
      maxBasketTvlUsd = impliedCapUsd;
      bottleneck = {
        mint: c.mint,
        symbol: c.symbol,
        impliedCapUsd,
      };
    }
  }

  if (!Number.isFinite(maxBasketTvlUsd)) {
    return { maxBasketTvlUsd: 0, bottleneck: null };
  }
  return { maxBasketTvlUsd, bottleneck };
}

export function computeKMultiplier(
  annualFeeRate: number,
  days: number,
): {
  k: number;
  feeSharePct: number;
  supplyMultiplier: number;
} {
  if (
    !Number.isFinite(annualFeeRate) ||
    annualFeeRate < 0 ||
    annualFeeRate >= 1 ||
    !Number.isFinite(days) ||
    days < 0
  ) {
    throw new Error("Invalid annualFeeRate or days for k multiplier");
  }
  const k = Math.pow(1 - annualFeeRate, days / 365);
  return {
    k,
    feeSharePct: 1 - k,
    supplyMultiplier: k > 0 ? 1 / k : Infinity,
  };
}

export type ConstituentRiskInput = {
  mintAuthorityActive: boolean | null;
  freezeAuthorityActive: boolean | null;
  liquidityUsd: number;
  gtScore: number | null;
  lpAdjustedTop10Pct: number | null;
  devHoldingPct?: number | null;
  isHoneypot?: boolean | null;
};

export type ConstituentRiskResult = {
  verdict: RiskVerdict;
  score: number;
  flags: string[];
  computedBy: "AjeyMarkets";
};

export function evaluateConstituentRisk(input: ConstituentRiskInput): ConstituentRiskResult {
  const flags: string[] = [];
  let verdict: RiskVerdict = "ADMIT";
  let score = 100;

  if (input.isHoneypot === true) {
    flags.push("Honeypot check triggered");
    verdict = "REJECT";
    score -= 80;
  }
  if (input.freezeAuthorityActive === true) {
    flags.push("Active freeze authority");
    verdict = "REJECT";
    score -= 60;
  }
  if (input.mintAuthorityActive === true) {
    flags.push("Active mint authority");
    verdict = "REJECT";
    score -= 50;
  }

  if (input.liquidityUsd < 25_000) {
    flags.push("Pool liquidity below $25,000 minimum");
    if (verdict !== "REJECT") verdict = "REDEEM_ONLY";
    score -= 40;
  } else if (input.liquidityUsd < 100_000) {
    flags.push("Thin pool liquidity (<$100,000)");
    if (verdict === "ADMIT") verdict = "WATCH";
    score -= 15;
  }

  if (input.lpAdjustedTop10Pct !== null) {
    if (input.lpAdjustedTop10Pct > 60) {
      flags.push(`LP-adjusted Top-10 concentration ${input.lpAdjustedTop10Pct.toFixed(1)}% (>60%)`);
      if (verdict === "ADMIT") verdict = "WATCH";
      score -= 25;
    } else if (input.lpAdjustedTop10Pct > 40) {
      flags.push(`Elevated Top-10 concentration ${input.lpAdjustedTop10Pct.toFixed(1)}%`);
      score -= 10;
    }
  }

  if (input.devHoldingPct != null && input.devHoldingPct > 20) {
    flags.push(`Developer holding ${input.devHoldingPct.toFixed(1)}% (>20%)`);
    if (verdict === "ADMIT") verdict = "WATCH";
    score -= 20;
  }

  if (input.gtScore !== null && input.gtScore < 60) {
    flags.push(`GT Score ${input.gtScore.toFixed(0)} (<60)`);
    if (verdict === "ADMIT") verdict = "WATCH";
    score -= 20;
  }

  return {
    verdict,
    score: Math.max(0, Math.min(100, Math.round(score))),
    flags,
    computedBy: "AjeyMarkets",
  };
}
