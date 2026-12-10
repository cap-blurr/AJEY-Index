import test from "node:test";
import assert from "node:assert/strict";
import {
  computeBasketCapacityCap,
  computeDepthCapacityUsd,
  computeKMultiplier,
  computeWeights,
  effectiveN,
  evaluateConstituentRisk,
  lpAdjustedTop10Share,
} from "../lib/coingecko/risk-engine.ts";
import { computeAtomicMintBudget } from "../lib/coingecko/solana-mints.ts";

test("atomic mint budget enforces 64-account Solana tx bounds", () => {
  // 20 names: 12 Token-2022 fits normally (12 + 8*2 + 12*3 = 64); 10 fits with SOL rebalance leg (+2)
  const normal20 = computeAtomicMintBudget({ splCount: 8, token2022Count: 12 });
  assert.equal(normal20.totalAccounts, 64);
  assert.equal(normal20.fitsAtomicTx, true);
  assert.equal(normal20.headroom, 0);
  assert.equal(normal20.maxToken2022AllowedAtSize, 12);

  const normal20Over = computeAtomicMintBudget({ splCount: 7, token2022Count: 13 });
  assert.equal(normal20Over.totalAccounts, 65);
  assert.equal(normal20Over.fitsAtomicTx, false);

  const rebalance20 = computeAtomicMintBudget({
    splCount: 10,
    token2022Count: 10,
    includeSolRebalanceLeg: true,
  });
  assert.equal(rebalance20.totalAccounts, 64);
  assert.equal(rebalance20.fitsAtomicTx, true);
  assert.equal(rebalance20.maxToken2022AllowedAtSize, 10);

  const budget18 = computeAtomicMintBudget({ splCount: 2, token2022Count: 16 });
  assert.equal(budget18.totalAccounts, 64);
  assert.equal(budget18.fitsAtomicTx, true);
});

test("weighting rules conserve total weight and cap sqrt(mcap) at 10%", () => {
  const items = Array.from({ length: 20 }, (_, i) => ({
    mint: `Mint${i + 1}`,
    mcap: i === 0 ? 2_000_000_000 : i === 1 ? 1_200_000_000 : 100_000_000 / (i + 1),
  }));

  const eq = computeWeights(items, "equal");
  assert.ok(Math.abs(eq.reduce((s, x) => s + x.weight, 0) - 1) < 1e-9);
  assert.ok(Math.abs(effectiveN(eq.map((x) => x.weight)) - 20) < 1e-9);

  const mcap = computeWeights(items, "mcap");
  assert.ok(Math.abs(mcap.reduce((s, x) => s + x.weight, 0) - 1) < 1e-9);
  const effMcap = effectiveN(mcap.map((x) => x.weight));

  const sqrtCapped = computeWeights(items, "sqrt_mcap_capped", 0.1);
  assert.ok(Math.abs(sqrtCapped.reduce((s, x) => s + x.weight, 0) - 1) < 1e-9);
  for (const w of sqrtCapped) {
    assert.ok(w.weight <= 0.1 + 1e-9, `Expected weight <= 0.10, got ${w.weight}`);
  }
  const effSqrt = effectiveN(sqrtCapped.map((x) => x.weight));
  assert.ok(effSqrt > effMcap, `Expected sqrtCapped effN (${effSqrt}) > mcap effN (${effMcap})`);

  // Small baskets (N < 10, e.g. 6-coin starter meme index) must NOT collapse to flat 1/N equal weight!
  const sixCoins = [
    { mint: "M1", mcap: 1_500_000_000 },
    { mint: "M2", mcap: 900_000_000 },
    { mint: "M3", mcap: 400_000_000 },
    { mint: "M4", mcap: 120_000_000 },
    { mint: "M5", mcap: 45_000_000 },
    { mint: "M6", mcap: 15_000_000 },
  ];
  const w6 = computeWeights(sixCoins, "sqrt_mcap_capped", 0.1);
  assert.ok(Math.abs(w6.reduce((s, x) => s + x.weight, 0) - 1) < 1e-9);
  assert.ok(w6[0].weight > w6[5].weight + 0.05, "6-coin capped sqrt(MCap) must preserve dispersion");
  for (const w of w6) {
    assert.ok(w.weight <= 1.4 / 6 + 1e-9, `Expected weight <= 23.33%, got ${w.weight}`);
  }
});

test("LP-adjusted Top-10 concentration excludes DEX pools and system labels", () => {
  const knownPools = new Set(["PoolAddress1111111111111111111111111111111"]);
  const holders = [
    { address: "PoolAddress1111111111111111111111111111111", percentage: 28.5, label: null },
    { address: "WalletA", percentage: 12.0, label: "Raydium Authority V4" },
    { address: "WalletB", percentage: 9.0, label: null },
    { address: "WalletC", percentage: 6.5, label: null },
    { address: "WalletD", percentage: 4.5, label: null },
  ];
  const res = lpAdjustedTop10Share(holders, knownPools);
  assert.equal(res.excludedPoolHolders, 2);
  assert.equal(res.rawTop10Pct, 60.5);
  assert.equal(res.lpAdjustedTop10Pct, 20.0);
});

test("depth-derived capacity cap identifies the tightest constituent bottleneck", () => {
  const cap = computeBasketCapacityCap([
    { mint: "A", symbol: "BIG", weight: 0.1, tokenBudgetUsd: computeDepthCapacityUsd(5_000_000, 0.02) },
    { mint: "B", symbol: "THIN", weight: 0.05, tokenBudgetUsd: computeDepthCapacityUsd(100_000, 0.02) },
  ]);
  // BIG allows $100k / 0.10 = $1,000,000; THIN allows $2k / 0.05 = $40,000
  assert.equal(cap.maxBasketTvlUsd, 40_000);
  assert.equal(cap.bottleneck?.symbol, "THIN");
});

test("k multiplier accrues exact 2% annual streaming fee over 365 days", () => {
  const res = computeKMultiplier(0.02, 365);
  assert.ok(Math.abs(res.k - 0.98) < 1e-12);
  assert.ok(Math.abs(res.feeSharePct - 0.02) < 1e-12);
  assert.ok(Math.abs(res.supplyMultiplier - 1 / 0.98) < 1e-12);
});

test("constituent risk gate rejects freeze/mint authorities and marks illiquid tokens redeem-only", () => {
  const frozen = evaluateConstituentRisk({
    mintAuthorityActive: false,
    freezeAuthorityActive: true,
    liquidityUsd: 500_000,
    gtScore: 85,
    lpAdjustedTop10Pct: 18,
  });
  assert.equal(frozen.verdict, "REJECT");

  const illiquid = evaluateConstituentRisk({
    mintAuthorityActive: false,
    freezeAuthorityActive: false,
    liquidityUsd: 12_000,
    gtScore: 78,
    lpAdjustedTop10Pct: 22,
  });
  assert.equal(illiquid.verdict, "REDEEM_ONLY");

  const clean = evaluateConstituentRisk({
    mintAuthorityActive: false,
    freezeAuthorityActive: false,
    liquidityUsd: 1_500_000,
    gtScore: 88,
    lpAdjustedTop10Pct: 24,
  });
  assert.equal(clean.verdict, "ADMIT");
  assert.equal(clean.computedBy, "AjeyMarkets");
});
