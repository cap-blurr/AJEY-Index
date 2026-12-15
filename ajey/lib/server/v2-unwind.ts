import {
  ComputeBudgetProgram,
  Connection,
  Keypair,
  PublicKey,
  Transaction,
} from "@solana/web3.js";
import { getAssociatedTokenAddressSync } from "@solana/spl-token";
import registryJson from "@/config/devnet-v2.json";
import { isCoinGeckoConfigured } from "@/lib/coingecko/client";
import { fetchOnchainTokenPrices, fetchSimpleCoinPrices } from "@/lib/coingecko/endpoints";
import { sendAndConfirmServerTxHttp } from "@/lib/solana/tx-executor";
import {
  K_ONE,
  SHARE_SCALE,
  buildBurnForClaimIx,
  buildClaimConstituentsIx,
  type DecodedBasket,
  type V2DeploymentRegistry,
} from "@/lib/solana/vault-v2";

const registry = registryJson as V2DeploymentRegistry;

export async function computeLiveBasketNavAndSol(basket: DecodedBasket): Promise<{
  navPerShareUsd: number;
  solPriceUsd: number;
}> {
  const testMintByDevnet = new Map((registry.testMints ?? []).map((m) => [m.mint, m]));
  const mainnetMints = Array.from(
    new Set(
      basket.constituents
        .map((c) => testMintByDevnet.get(c.mint)?.mainnetMint)
        .filter((x): x is string => Boolean(x)),
    ),
  );

  let solPriceUsd = 155;
  let tokenPrices: Record<string, { priceUsd: number | null }> = {};

  if (isCoinGeckoConfigured()) {
    const [solRes, tokRes] = await Promise.allSettled([
      fetchSimpleCoinPrices(["solana"]),
      mainnetMints.length > 0
        ? fetchOnchainTokenPrices(mainnetMints)
        : Promise.resolve({ prices: {} as Record<string, { priceUsd: number | null }> }),
    ]);
    if (solRes.status === "fulfilled") {
      const px = Number(solRes.value.prices?.solana?.usd ?? 0);
      if (Number.isFinite(px) && px > 1) solPriceUsd = px;
    }
    if (tokRes.status === "fulfilled") {
      tokenPrices = tokRes.value.prices;
    }
  }

  const kNum = Number(basket.kScale) / Number(K_ONE);
  let navPerShareUsd = 0;
  for (const c of basket.constituents) {
    if (c.writtenOff) continue;
    const meta = testMintByDevnet.get(c.mint);
    const livePx = meta?.mainnetMint ? tokenPrices[meta.mainnetMint]?.priceUsd : null;
    const px = livePx && livePx > 0 ? livePx : (meta?.referencePriceUsd ?? 0.05);
    navPerShareUsd += (Number(c.baseUnits) / 10 ** c.decimals) * kNum * px;
  }

  return {
    navPerShareUsd: navPerShareUsd > 0 ? navPerShareUsd : 1.0,
    solPriceUsd,
  };
}

/**
 * Unwinds Keeper-held index shares back into the underlying vault reserves on-chain:
 * 1) Calls `burn_for_claim` to permanently burn shares and accrue `redeem_fee_bps` on-chain.
 * 2) Calls `claim_constituents` in bounded slices to release underlying coins held in trust.
 * Unconditional — executes even if global `mint_paused` is active.
 */
export async function unwindKeeperSharesOnChain(
  connection: Connection,
  operator: Keypair,
  basket: DecodedBasket,
): Promise<{
  unwound: boolean;
  sharesBurned: string;
  burnSignature: string | null;
  claimSignatures: string[];
}> {
  const shareMintPk = new PublicKey(basket.shareMint);
  const keeperShareAta = getAssociatedTokenAddressSync(shareMintPk, operator.publicKey);
  const ataInfo = await connection.getAccountInfo(keeperShareAta);
  const keeperBal =
    ataInfo && ataInfo.data.length >= 72 ? ataInfo.data.readBigUInt64LE(64) : 0n;

  if (keeperBal < SHARE_SCALE) {
    return {
      unwound: false,
      sharesBurned: "0",
      burnSignature: null,
      claimSignatures: [],
    };
  }

  const claimNonce = BigInt(Date.now());
  const { ix: burnIx, claimPda } = buildBurnForClaimIx({
    redeemer: operator.publicKey,
    basket,
    burnShares: keeperBal,
    claimNonce,
  });

  const burnTx = new Transaction().add(
    ComputeBudgetProgram.setComputeUnitLimit({ units: 260_000 }),
    burnIx,
  );
  const burnSignature = await sendAndConfirmServerTxHttp(connection, burnTx, [operator]);

  const activeIndices = basket.constituents
    .map((c, idx) => (c.writtenOff ? -1 : idx))
    .filter((idx) => idx >= 0);

  const claimSignatures: string[] = [];
  for (let i = 0; i < activeIndices.length; i += 5) {
    const slice = activeIndices.slice(i, i + 5);
    const { ix: claimIx, ataInitIxs } = buildClaimConstituentsIx({
      caller: operator.publicKey,
      redeemer: operator.publicKey,
      basket,
      claimPda,
      indices: slice,
    });
    const claimTx = new Transaction().add(
      ComputeBudgetProgram.setComputeUnitLimit({ units: 360_000 }),
      ...ataInitIxs,
      claimIx,
    );
    const sig = await sendAndConfirmServerTxHttp(connection, claimTx, [operator]);
    claimSignatures.push(sig);
  }

  return {
    unwound: true,
    sharesBurned: keeperBal.toString(),
    burnSignature,
    claimSignatures,
  };
}
