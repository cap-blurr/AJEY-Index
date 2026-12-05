import fs from "node:fs";
import path from "node:path";
import { Connection, PublicKey } from "@solana/web3.js";

const SPL_TOKEN_PROGRAM_ID = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
const TOKEN_2022_PROGRAM_ID = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb";
const COINGECKO_PRO_BASE = "https://pro-api.coingecko.com/api/v3";
const SOLANA_TX_ACCOUNT_LIMIT = 64;
const LP_OR_SYSTEM_LABEL_RE =
  /\b(raydium|meteora|orca|pumpswap|pump\.fun|whirlpool|dlmm|clmm|amm|pool|liquidity|vault|burn|escrow|lock|bonding)\b/i;

function loadEnvLocal(envPath) {
  if (!fs.existsSync(envPath)) return;
  const raw = fs.readFileSync(envPath, "utf8");
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    let val = trimmed.slice(eq + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (!process.env[key]) {
      process.env[key] = val;
    }
  }
}

function toNum(v) {
  if (v === null || v === undefined || v === "") return null;
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : null;
}

function computeBudget(splCount, token2022Count, includeSolRebalanceLeg = false) {
  const sharedAccounts = 12;
  const rebalanceSolAccounts = includeSolRebalanceLeg ? 2 : 0;
  const totalConstituents = splCount + token2022Count;
  const totalAccounts =
    sharedAccounts + rebalanceSolAccounts + splCount * 2 + token2022Count * 3;
  const maxToken2022AllowedAtSize = Math.max(
    0,
    Math.min(
      totalConstituents,
      SOLANA_TX_ACCOUNT_LIMIT - sharedAccounts - rebalanceSolAccounts - 2 * totalConstituents,
    ),
  );
  return {
    totalAccounts,
    limit: SOLANA_TX_ACCOUNT_LIMIT,
    fitsAtomicTx: totalAccounts <= SOLANA_TX_ACCOUNT_LIMIT,
    headroom: SOLANA_TX_ACCOUNT_LIMIT - totalAccounts,
    maxToken2022AllowedAtSize,
  };
}

function effectiveN(weights) {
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

function computeWeights(items, rule, maxCap = 0.1) {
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
  const effectiveCap = n * maxCap >= 1 ? maxCap : 1 / n;
  const weights = positiveScores.map((s) => s / totalScore);
  const locked = new Array(n).fill(false);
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
    if (!changed || excess <= 1e-12 || unlockedSum <= 0) break;
    for (let i = 0; i < n; i++) {
      if (!locked[i]) weights[i] += excess * (weights[i] / unlockedSum);
    }
  }
  const finalSum = weights.reduce((acc, w) => acc + w, 0);
  return items.map((item, idx) => ({
    mint: item.mint,
    weight: finalSum > 0 ? weights[idx] / finalSum : 1 / n,
  }));
}

function lpAdjustedTop10Share(holders, knownPoolAddresses = new Set()) {
  const rawTop10Pct = holders
    .slice(0, 10)
    .reduce((acc, h) => acc + (Number.isFinite(h.percentage) ? h.percentage : 0), 0);
  let excludedPoolHolders = 0;
  const nonPool = [];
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

function computeDepthCapacityUsd(totalPoolLiquidityUsd, depthFraction = 0.02) {
  if (!Number.isFinite(totalPoolLiquidityUsd) || totalPoolLiquidityUsd <= 0) return 0;
  return totalPoolLiquidityUsd * depthFraction;
}

function computeBasketCapacityCap(constituents) {
  let maxBasketTvlUsd = Infinity;
  let bottleneck = null;
  for (const c of constituents) {
    if (!Number.isFinite(c.weight) || c.weight <= 0) continue;
    const budget = Number.isFinite(c.tokenBudgetUsd) && c.tokenBudgetUsd >= 0 ? c.tokenBudgetUsd : 0;
    const impliedCapUsd = budget / c.weight;
    if (impliedCapUsd < maxBasketTvlUsd) {
      maxBasketTvlUsd = impliedCapUsd;
      bottleneck = { mint: c.mint, symbol: c.symbol, impliedCapUsd };
    }
  }
  if (!Number.isFinite(maxBasketTvlUsd)) return { maxBasketTvlUsd: 0, bottleneck: null };
  return { maxBasketTvlUsd, bottleneck };
}

function evaluateConstituentRisk(input) {
  const flags = [];
  let verdict = "ADMIT";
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

async function mapWithConcurrency(items, limit, worker) {
  const results = new Array(items.length);
  let cursor = 0;
  async function run() {
    while (cursor < items.length) {
      const idx = cursor++;
      results[idx] = await worker(items[idx]);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, () => run()));
  return results;
}

async function cgGet(apiPath, cgKey) {
  const res = await fetch(`${COINGECKO_PRO_BASE}${apiPath}`, {
    headers: { Accept: "application/json", "x-cg-pro-api-key": cgKey },
    signal: AbortSignal.timeout(12_000),
  });
  if (!res.ok) {
    const err = new Error(`CoinGecko HTTP ${res.status} on ${apiPath}`);
    err.status = res.status;
    throw err;
  }
  return res.json();
}

async function fetchMintAccountsWithFallback(pubkeys, rpcCandidates) {
  let lastErr = null;
  for (const rpcUrl of rpcCandidates) {
    try {
      const connection = new Connection(rpcUrl, "confirmed");
      const infos = await Promise.race([
        connection.getMultipleAccountsInfo(pubkeys, "confirmed"),
        new Promise((_, reject) =>
          setTimeout(() => reject(new Error(`RPC timeout (${rpcUrl})`)), 12_000),
        ),
      ]);
      return { rpcUrl, infos };
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr ?? new Error("All Solana RPC candidates failed");
}

function fmtUsd(n) {
  if (n === null || n === undefined || !Number.isFinite(n)) return "n/a";
  if (n >= 1_000_000) return `$${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 1_000) return `$${(n / 1_000).toFixed(1)}k`;
  return `$${n.toFixed(2)}`;
}

async function main() {
  const ajeyRoot = process.cwd();
  loadEnvLocal(path.join(ajeyRoot, ".env.local"));

  const snapshotPath = path.join(ajeyRoot, "data", "market-snapshot.json");
  const snapshot = JSON.parse(fs.readFileSync(snapshotPath, "utf8"));
  const cult20 = snapshot.indexes.find((i) => i.id === "meme20");
  if (!cult20) {
    throw new Error("CULT20 (meme20) not found in data/market-snapshot.json");
  }

  const rpcCandidates = [
    process.env.SOLANA_MAINNET_RPC_URL?.trim(),
    "https://api.mainnet-beta.solana.com",
    "https://solana-rpc.publicnode.com",
  ].filter(Boolean);

  const pubkeys = cult20.holdings.map((h) => new PublicKey(h.mint));
  const { rpcUrl, infos } = await fetchMintAccountsWithFallback(pubkeys, rpcCandidates);

  const constituents = cult20.holdings.map((h, idx) => {
    const info = infos[idx];
    if (!info) {
      return {
        symbol: h.symbol,
        mint: h.mint,
        standard: "unknown",
        dataLength: null,
        hasExtensions: false,
        decimals: null,
        mintAuthorityActive: null,
        freezeAuthorityActive: null,
        error: "Account not found",
      };
    }
    const ownerProgram = info.owner.toBase58();
    const standard =
      ownerProgram === SPL_TOKEN_PROGRAM_ID
        ? "spl"
        : ownerProgram === TOKEN_2022_PROGRAM_ID
          ? "token-2022"
          : "unknown";
    const dataLength = info.data.length;
    const mintAuthorityActive = dataLength >= 82 ? info.data.readUInt32LE(0) !== 0 : null;
    const decimals = dataLength >= 82 ? info.data.readUInt8(44) : null;
    const freezeAuthorityActive = dataLength >= 82 ? info.data.readUInt32LE(46) !== 0 : null;

    return {
      symbol: h.symbol,
      mint: h.mint,
      standard,
      dataLength,
      hasExtensions: standard === "token-2022" && dataLength > 82,
      decimals,
      mintAuthorityActive,
      freezeAuthorityActive,
    };
  });

  const cgKey = process.env.COINGECKO_API_KEY?.trim();
  let coingeckoEnriched = false;
  const warnings = [];
  const multiByMint = new Map();
  const infoByMint = new Map();
  const holdersByMint = new Map();
  let endpointCounts = { multi: 0, info: 0, topHolders: 0 };

  if (cgKey) {
    const mints = cult20.holdings.map((h) => h.mint);
    const multiJson = await cgGet(
      `/onchain/networks/solana/tokens/multi/${mints.join(",")}?include=top_pools`,
      cgKey,
    );
    endpointCounts.multi = 1;
    for (const row of multiJson.data || []) {
      const attr = row.attributes || {};
      const topPoolAddresses = (row.relationships?.top_pools?.data || []).map((p) =>
        p.id.replace(/^solana_/, ""),
      );
      multiByMint.set(attr.address, { attr, topPoolAddresses });
    }

    await mapWithConcurrency(mints, 4, async (mint) => {
      try {
        const infoJson = await cgGet(`/onchain/networks/solana/tokens/${mint}/info`, cgKey);
        infoByMint.set(mint, infoJson.data?.attributes || {});
        endpointCounts.info++;
      } catch (err) {
        warnings.push(`info(${mint}): ${err.message}`);
      }
      try {
        const holdersJson = await cgGet(
          `/onchain/networks/solana/tokens/${mint}/top_holders?holders=20`,
          cgKey,
        );
        holdersByMint.set(mint, holdersJson.data?.attributes?.holders || []);
        endpointCounts.topHolders++;
      } catch (err) {
        warnings.push(`top_holders(${mint}): ${err.message}`);
      }
    });

    coingeckoEnriched = multiByMint.size > 0;
  }

  for (const c of constituents) {
    const multi = multiByMint.get(c.mint);
    const info = infoByMint.get(c.mint);
    const holders = holdersByMint.get(c.mint);

    if (multi) {
      const a = multi.attr;
      c.priceUsd = toNum(a.price_usd);
      c.marketCapUsd = toNum(a.market_cap_usd) ?? toNum(a.fdv_usd);
      c.fdvUsd = toNum(a.fdv_usd);
      c.liquidityUsd = toNum(a.total_reserve_in_usd);
      c.volume24hUsd = toNum(a.volume_usd?.h24);
      c.topPoolAddresses = multi.topPoolAddresses;
    } else if (coingeckoEnriched) {
      c.priceUsd = null;
      c.marketCapUsd = null;
      c.fdvUsd = null;
      c.liquidityUsd = null;
      c.volume24hUsd = null;
      c.topPoolAddresses = [];
    }

    if (info) {
      c.gtScore = toNum(info.gt_score);
      c.holderCount = toNum(info.holders?.count);
      c.devHoldingPct = toNum(info.holders?.distribution_percentage?.dev);
      c.isHoneypot = info.is_honeypot ?? null;
      c.coingeckoCoinId = info.coingecko_coin_id ?? null;
    }

    if (holders?.length) {
      const mappedHolders = holders.map((h) => ({
        address: h.address,
        label: h.label ?? null,
        percentage: toNum(h.percentage) ?? 0,
      }));
      const conc = lpAdjustedTop10Share(mappedHolders, new Set(multi?.topPoolAddresses || []));
      c.rawTop10Pct = conc.rawTop10Pct;
      c.lpAdjustedTop10Pct = conc.lpAdjustedTop10Pct;
      c.excludedPoolHolders = conc.excludedPoolHolders;
    } else {
      c.rawTop10Pct = toNum(info?.holders?.distribution_percentage?.top_10);
      c.lpAdjustedTop10Pct = c.rawTop10Pct;
      c.excludedPoolHolders = 0;
    }

    if (coingeckoEnriched) {
      c.depthBudgetUsd = Number(computeDepthCapacityUsd(c.liquidityUsd ?? 0, 0.02).toFixed(2));
      c.risk = evaluateConstituentRisk({
        mintAuthorityActive: c.mintAuthorityActive,
        freezeAuthorityActive: c.freezeAuthorityActive,
        liquidityUsd: c.liquidityUsd ?? 0,
        gtScore: c.gtScore ?? null,
        lpAdjustedTop10Pct: c.lpAdjustedTop10Pct ?? null,
        devHoldingPct: c.devHoldingPct ?? null,
        isHoneypot: c.isHoneypot ?? null,
      });
    }
  }

  const splCount = constituents.filter((c) => c.standard === "spl").length;
  const token2022Count = constituents.filter((c) => c.standard === "token-2022").length;
  const unknownCount = constituents.filter((c) => c.standard === "unknown").length;
  const activeMintAuth = constituents.filter((c) => c.mintAuthorityActive === true).map((c) => c.symbol);
  const activeFreezeAuth = constituents.filter((c) => c.freezeAuthorityActive === true).map((c) => c.symbol);

  const normalBudget = computeBudget(splCount, token2022Count, false);
  const rebalanceBudget = computeBudget(splCount, token2022Count, true);

  let weightingComparison = null;
  let capacityCap = null;
  let verdictCounts = null;

  if (coingeckoEnriched) {
    const weightInputs = constituents.map((c) => ({
      mint: c.mint,
      mcap: c.marketCapUsd ?? 1,
    }));
    const equalW = computeWeights(weightInputs, "equal");
    const mcapW = computeWeights(weightInputs, "mcap");
    const sqrtCappedW = computeWeights(weightInputs, "sqrt_mcap_capped", 0.1);
    const weightMap = new Map(sqrtCappedW.map((w) => [w.mint, w.weight]));

    for (const c of constituents) {
      c.sqrtCappedWeightPct = Number(((weightMap.get(c.mint) ?? 0) * 100).toFixed(2));
    }

    weightingComparison = {
      equalEffectiveN: Number(effectiveN(equalW.map((w) => w.weight)).toFixed(2)),
      mcapEffectiveN: Number(effectiveN(mcapW.map((w) => w.weight)).toFixed(2)),
      sqrtCappedEffectiveN: Number(effectiveN(sqrtCappedW.map((w) => w.weight)).toFixed(2)),
      mcapMaxWeightPct: Number((Math.max(...mcapW.map((w) => w.weight)) * 100).toFixed(2)),
      sqrtCappedMaxWeightPct: Number(
        (Math.max(...sqrtCappedW.map((w) => w.weight)) * 100).toFixed(2),
      ),
    };

    const rawCap = computeBasketCapacityCap(
      constituents.map((c) => ({
        mint: c.mint,
        symbol: c.symbol,
        weight: weightMap.get(c.mint) ?? 1 / constituents.length,
        tokenBudgetUsd: c.depthBudgetUsd ?? 0,
      })),
    );
    capacityCap = {
      maxBasketTvlUsd: Number(rawCap.maxBasketTvlUsd.toFixed(2)),
      bottleneck: rawCap.bottleneck
        ? {
            mint: rawCap.bottleneck.mint,
            symbol: rawCap.bottleneck.symbol,
            impliedCapUsd: Number(rawCap.bottleneck.impliedCapUsd.toFixed(2)),
          }
        : null,
    };

    verdictCounts = {
      ADMIT: constituents.filter((c) => c.risk?.verdict === "ADMIT").length,
      WATCH: constituents.filter((c) => c.risk?.verdict === "WATCH").length,
      REDEEM_ONLY: constituents.filter((c) => c.risk?.verdict === "REDEEM_ONLY").length,
      REJECT: constituents.filter((c) => c.risk?.verdict === "REJECT").length,
    };
  }

  const report = {
    auditedAt: new Date().toISOString(),
    rpcEndpoint: new URL(rpcUrl).origin,
    coingeckoEnriched,
    computedBy: "AjeyMarkets",
    attribution: {
      coingecko: "Data provided by CoinGecko",
      geckoterminal: "On-chain data provided by GeckoTerminal",
    },
    endpointCounts,
    basket: {
      id: cult20.id,
      ticker: cult20.ticker,
      name: cult20.name,
      totalConstituents: constituents.length,
    },
    standards: {
      splCount,
      token2022Count,
      unknownCount,
      token2022Symbols: constituents.filter((c) => c.standard === "token-2022").map((c) => c.symbol),
    },
    authorities: {
      activeMintAuthoritySymbols: activeMintAuth,
      activeFreezeAuthoritySymbols: activeFreezeAuth,
    },
    atomicMintBudget: {
      normal: normalBudget,
      duringRebalance: rebalanceBudget,
    },
    weightingComparison,
    capacityCap,
    verdictCounts,
    warnings,
    constituents,
  };

  const outPath = path.join(ajeyRoot, "docs", "hackathon", "cult20-audit.json");
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, JSON.stringify(report, null, 2) + "\n", "utf8");

  console.log("=== CULT20 Live Solana + CoinGecko Analyst Audit ===");
  console.log(
    `RPC: ${report.rpcEndpoint} | CoinGecko enriched: ${coingeckoEnriched} (multi=${endpointCounts.multi}, info=${endpointCounts.info}, top_holders=${endpointCounts.topHolders})`,
  );
  console.log(
    `SPL: ${splCount} | Token-2022: ${token2022Count} (${report.standards.token2022Symbols.join(", ") || "none"}) | Unknown: ${unknownCount}`,
  );
  console.log(
    `Active Mint Auth: ${activeMintAuth.join(", ") || "none"} | Active Freeze Auth: ${activeFreezeAuth.join(", ") || "none"}`,
  );
  console.log(
    `Atomic Mint: normal=${normalBudget.totalAccounts}/${normalBudget.limit} (headroom ${normalBudget.headroom}), rebalance=${rebalanceBudget.totalAccounts}/${rebalanceBudget.limit} (headroom ${rebalanceBudget.headroom})`,
  );
  if (weightingComparison && capacityCap) {
    console.log(
      `Effective N: Equal=${weightingComparison.equalEffectiveN} | Mcap=${weightingComparison.mcapEffectiveN} (max ${weightingComparison.mcapMaxWeightPct}%) | CappedSqrt=${weightingComparison.sqrtCappedEffectiveN} (max ${weightingComparison.sqrtCappedMaxWeightPct}%)`,
    );
    console.log(
      `2% Depth Capacity Cap: ${fmtUsd(capacityCap.maxBasketTvlUsd)} (bottleneck: ${capacityCap.bottleneck?.symbol ?? "n/a"} @ ${fmtUsd(capacityCap.bottleneck?.impliedCapUsd)})`,
    );
    console.log(`Risk Verdicts (AjeyMarkets): ${JSON.stringify(verdictCounts)}`);
    console.log("\nSymbol       Std       MCap       PoolLiq    GT   RawT10  LPAdjT10  Wt%    2%Cap      Verdict");
    for (const c of constituents) {
      const sym = c.symbol.padEnd(11);
      const std = (c.standard === "token-2022" ? "T22" : "SPL").padEnd(8);
      const mc = fmtUsd(c.marketCapUsd).padEnd(10);
      const liq = fmtUsd(c.liquidityUsd).padEnd(10);
      const gt = (c.gtScore != null ? c.gtScore.toFixed(0) : "n/a").padEnd(4);
      const rt10 = (c.rawTop10Pct != null ? `${c.rawTop10Pct.toFixed(1)}%` : "n/a").padEnd(7);
      const lt10 = (c.lpAdjustedTop10Pct != null ? `${c.lpAdjustedTop10Pct.toFixed(1)}%` : "n/a").padEnd(9);
      const wt = (c.sqrtCappedWeightPct != null ? `${c.sqrtCappedWeightPct.toFixed(1)}%` : "n/a").padEnd(6);
      const cap = fmtUsd(c.depthBudgetUsd).padEnd(10);
      const verd = c.risk?.verdict ?? "n/a";
      console.log(`${sym} ${std} ${mc} ${liq} ${gt} ${rt10} ${lt10} ${wt} ${cap} ${verd}`);
    }
  }
  if (warnings.length) {
    console.log(`Warnings (${warnings.length}):`, warnings.slice(0, 5));
  }
  console.log(`Saved: ${outPath}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
