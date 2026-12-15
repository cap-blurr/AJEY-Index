import { Connection, PublicKey } from "@solana/web3.js";
import registryJson from "../../config/devnet-v2.json" with { type: "json" };
import { isCoinGeckoConfigured } from "../coingecko/client.ts";
import { fetchOnchainTokenPrices } from "../coingecko/endpoints.ts";
import {
  K_ONE,
  VAULT_V2_PROGRAM_ID,
  decodeBasket,
  type V2DeploymentRegistry,
} from "../solana/vault-v2.ts";
import { STARTER_MEME_INDEXES } from "../starter-indexes.ts";

const registry = registryJson as V2DeploymentRegistry;
const PREVIEW_CACHE_TTL_MS = 60_000;
const previewCache = new Map<string, { value: VaultSocialPreview; expiresAt: number }>();

export type VaultSocialPreview = {
  id: string;
  basketPda: string | null;
  name: string;
  symbol: string;
  tagline: string;
  vibeBadge: string;
  accent: string;
  constituentSymbols: string[];
  constituentCount: number;
  navPerShareUsd: number | null;
  return24hPct: number | null;
  creatorFeeSplitLabel: string;
};

export function buildStaticVaultPreview(idParam: string): VaultSocialPreview {
  const clean = decodeURIComponent(idParam || "").trim();
  const lower = clean.toLowerCase();

  if (!clean || lower === "app" || lower === "default") {
    const cult = STARTER_MEME_INDEXES[0];
    return {
      id: "app",
      basketPda: null,
      name: "Solana Meme Index Markets",
      symbol: "AJEY",
      tagline:
        "Spin a meme basket, backtest live CoinGecko ROI, launch in 1 click, and earn 60% creator fees.",
      vibeBadge: "SOLANA MEME INDEXES",
      accent: "#ff2e88",
      constituentSymbols: cult.symbols.slice(0, 8),
      constituentCount: 20,
      navPerShareUsd: null,
      return24hPct: null,
      creatorFeeSplitLabel: "60% Creator Fee Share",
    };
  }

  const regEntry = (registry.baskets ?? []).find(
    (b) =>
      b.id.toLowerCase() === lower ||
      b.symbol.toLowerCase() === lower ||
      b.basketPda.toLowerCase() === lower,
  );
  const starter = STARTER_MEME_INDEXES.find(
    (s) =>
      s.id.toLowerCase() === lower ||
      s.symbol.toLowerCase() === lower ||
      (regEntry && s.id.toLowerCase() === regEntry.id.toLowerCase()),
  );

  if (starter) {
    return {
      id: regEntry?.id ?? starter.id,
      basketPda: regEntry?.basketPda ?? null,
      name: starter.name,
      symbol: starter.symbol,
      tagline: starter.tagline,
      vibeBadge: starter.vibeBadge,
      accent: starter.accent,
      constituentSymbols: starter.symbols,
      constituentCount: starter.symbols.length,
      navPerShareUsd: 1.0,
      return24hPct: null,
      creatorFeeSplitLabel:
        regEntry?.tier === 0 ? "Flagship Index Vault" : "60% Creator / 40% Protocol",
    };
  }

  let validPda: string | null = null;
  try {
    validPda = new PublicKey(clean).toBase58();
  } catch {
    validPda = regEntry?.basketPda ?? null;
  }

  return {
    id: clean,
    basketPda: validPda,
    name: regEntry?.name ?? "Creator Meme Index",
    symbol: regEntry?.symbol ?? "MEME",
    tagline:
      "Diversified Solana memecoin basket backed 100% in-kind with 1-click SOL Zap & unconditional exits.",
    vibeBadge: "CREATOR VAULT",
    accent: "#00e5ff",
    constituentSymbols: ["BONK", "$WIF", "POPCAT", "PENGU", "FARTCOIN", "MEW"],
    constituentCount: 6,
    navPerShareUsd: 1.0,
    return24hPct: null,
    creatorFeeSplitLabel: "60% Creator / 40% Protocol",
  };
}

export async function resolveLiveVaultPreview(idParam: string): Promise<VaultSocialPreview> {
  const cacheKey = decodeURIComponent(idParam || "").trim().toLowerCase() || "default";
  const cached = previewCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.value;
  }

  const base = buildStaticVaultPreview(idParam);
  if (!base.basketPda) return base;

  const work = async (): Promise<VaultSocialPreview> => {
    const connection = new Connection(
      process.env.SOLANA_RPC_URL ?? "https://api.devnet.solana.com",
      "confirmed",
    );
    const acc = await connection.getAccountInfo(new PublicKey(base.basketPda!));
    if (!acc || !acc.owner.equals(VAULT_V2_PROGRAM_ID)) return base;

    const decoded = decodeBasket(base.basketPda!, acc.data);
    const testMintByDevnet = new Map((registry.testMints ?? []).map((m) => [m.mint, m]));
    const symbols = decoded.constituents.map(
      (c) => testMintByDevnet.get(c.mint)?.symbol ?? c.mint.slice(0, 4).toUpperCase(),
    );

    const mainnetMints = Array.from(
      new Set(
        decoded.constituents
          .map((c) => testMintByDevnet.get(c.mint)?.mainnetMint)
          .filter((x): x is string => Boolean(x)),
      ),
    );

    let livePrices: Record<
      string,
      { priceUsd: number | null; priceChange24hPct: number | null }
    > = {};
    if (mainnetMints.length > 0 && isCoinGeckoConfigured()) {
      try {
        const pxRes = await fetchOnchainTokenPrices(mainnetMints);
        livePrices = pxRes.prices;
      } catch {
        livePrices = {};
      }
    }

    const kNum = Number(decoded.kScale) / Number(K_ONE);
    let navUsd = 0;
    let prevNavUsd = 0;
    for (const c of decoded.constituents) {
      if (c.writtenOff) continue;
      const meta = testMintByDevnet.get(c.mint);
      const pxEntry = meta?.mainnetMint ? livePrices[meta.mainnetMint] : undefined;
      const px =
        pxEntry?.priceUsd && pxEntry.priceUsd > 0
          ? pxEntry.priceUsd
          : (meta?.referencePriceUsd ?? 0.05);
      const slice = (Number(c.baseUnits) / 10 ** c.decimals) * kNum * px;
      navUsd += slice;
      const chg = pxEntry?.priceChange24hPct ?? 0;
      const denom = 1 + chg / 100;
      prevNavUsd += denom > 0.05 ? slice / denom : slice;
    }

    const ret24h =
      prevNavUsd > 0 && Object.keys(livePrices).length > 0
        ? Number((((navUsd - prevNavUsd) / prevNavUsd) * 100).toFixed(2))
        : base.return24hPct;

    // Only keep starter tagline if this PDA actually matches the starter registry entry
    const isCanonicalStarter = (registry.baskets ?? []).some(
      (r) => r.basketPda === decoded.address,
    );

    return {
      id: base.id,
      basketPda: decoded.address,
      name: decoded.name,
      symbol: decoded.symbol,
      tagline: isCanonicalStarter
        ? base.tagline
        : `${decoded.constituents.length} Solana memes bundled in one index · Buy with SOL, sell back to SOL anytime.`,
      vibeBadge: decoded.tier === 0 ? "FLAGSHIP INDEX" : "SOLANA MEME INDEX",
      accent: isCanonicalStarter ? base.accent : "#ff2e88",
      constituentSymbols: symbols,
      constituentCount: decoded.constituents.length,
      navPerShareUsd: navUsd > 0 ? Number(navUsd.toFixed(4)) : base.navPerShareUsd,
      return24hPct: ret24h,
      creatorFeeSplitLabel:
        decoded.tier === 0 ? "Flagship Protocol Vault" : "SOL In · SOL Out",
    };
  };

  try {
    const resolved = await Promise.race([
      work(),
      new Promise<VaultSocialPreview>((resolve) => setTimeout(() => resolve(base), 2800)),
    ]);
    previewCache.set(cacheKey, {
      value: resolved,
      expiresAt: Date.now() + PREVIEW_CACHE_TTL_MS,
    });
    return resolved;
  } catch {
    return base;
  }
}
