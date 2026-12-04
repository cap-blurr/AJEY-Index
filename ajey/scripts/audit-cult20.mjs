import fs from "node:fs";
import path from "node:path";
import { Connection, PublicKey } from "@solana/web3.js";

const SPL_TOKEN_PROGRAM_ID = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
const TOKEN_2022_PROGRAM_ID = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb";
const COINGECKO_PRO_BASE = "https://pro-api.coingecko.com/api/v3";
const SOLANA_TX_ACCOUNT_LIMIT = 64;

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
  if (cgKey) {
    const joined = cult20.holdings.map((h) => h.mint).join(",");
    const res = await fetch(
      `${COINGECKO_PRO_BASE}/onchain/networks/solana/tokens/multi/${joined}?include=top_pools`,
      { headers: { Accept: "application/json", "x-cg-pro-api-key": cgKey } },
    );
    if (res.ok) {
      const json = await res.json();
      const byMint = new Map((json.data || []).map((row) => [row.attributes.address, row.attributes]));
      for (const c of constituents) {
        const attr = byMint.get(c.mint);
        if (attr) {
          c.priceUsd = attr.price_usd != null ? Number(attr.price_usd) : null;
          c.marketCapUsd = attr.market_cap_usd != null ? Number(attr.market_cap_usd) : null;
          c.liquidityUsd =
            attr.total_reserve_in_usd != null ? Number(attr.total_reserve_in_usd) : null;
          c.volume24hUsd =
            attr.volume_usd?.h24 != null ? Number(attr.volume_usd.h24) : null;
        }
      }
      coingeckoEnriched = true;
    }
  }

  const splCount = constituents.filter((c) => c.standard === "spl").length;
  const token2022Count = constituents.filter((c) => c.standard === "token-2022").length;
  const unknownCount = constituents.filter((c) => c.standard === "unknown").length;
  const activeMintAuth = constituents.filter((c) => c.mintAuthorityActive === true).map((c) => c.symbol);
  const activeFreezeAuth = constituents.filter((c) => c.freezeAuthorityActive === true).map((c) => c.symbol);

  const normalBudget = computeBudget(splCount, token2022Count, false);
  const rebalanceBudget = computeBudget(splCount, token2022Count, true);

  const report = {
    auditedAt: new Date().toISOString(),
    rpcEndpoint: new URL(rpcUrl).origin,
    coingeckoEnriched,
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
    constituents,
  };

  const outPath = path.join(ajeyRoot, "docs", "hackathon", "cult20-audit.json");
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, JSON.stringify(report, null, 2) + "\n", "utf8");

  console.log("=== CULT20 Live Solana Mint Audit ===");
  console.log(`RPC: ${report.rpcEndpoint} | CoinGecko enriched: ${coingeckoEnriched}`);
  console.log(`SPL: ${splCount} | Token-2022: ${token2022Count} (${report.standards.token2022Symbols.join(", ") || "none"}) | Unknown: ${unknownCount}`);
  console.log(`Active Mint Auth: ${activeMintAuth.join(", ") || "none"} | Active Freeze Auth: ${activeFreezeAuth.join(", ") || "none"}`);
  console.log(`Atomic Mint (normal): ${normalBudget.totalAccounts}/${normalBudget.limit} accounts (fits=${normalBudget.fitsAtomicTx}, headroom=${normalBudget.headroom})`);
  console.log(`Atomic Mint (rebalance w/ SOL leg): ${rebalanceBudget.totalAccounts}/${rebalanceBudget.limit} accounts (fits=${rebalanceBudget.fitsAtomicTx}, headroom=${rebalanceBudget.headroom})`);
  console.log(`Saved: ${outPath}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
