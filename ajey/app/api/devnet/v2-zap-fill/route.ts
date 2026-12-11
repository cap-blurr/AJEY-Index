import { NextRequest, NextResponse } from "next/server";
import { loadOperatorKeypair } from "@/lib/server/devnet-operator";
import {
  AddressLookupTableAccount,
  AddressLookupTableProgram,
  ComputeBudgetProgram,
  Connection,
  Keypair,
  PublicKey,
  Transaction,
  TransactionInstruction,
  TransactionMessage,
  VersionedTransaction,
  sendAndConfirmTransaction,
} from "@solana/web3.js";
import {
  TOKEN_2022_PROGRAM_ID,
  TOKEN_PROGRAM_ID,
  createAssociatedTokenAccountIdempotentInstruction,
  createMintToInstruction,
  getAssociatedTokenAddressSync,
} from "@solana/spl-token";
import registryJson from "@/config/devnet-v2.json";
import { isCoinGeckoConfigured } from "@/lib/coingecko/client";
import { fetchOnchainTokensMulti } from "@/lib/coingecko/endpoints";
import { boundedJson, requestGuard } from "@/lib/server/http";
import {
  computeSafeSupplyCapWholeShares,
  confirmSignatureHttp,
  getMultipleAccountsInfoChunked,
} from "@/lib/solana/tx-executor";
import {
  DEVNET_GENESIS_HASH,
  K_ONE,
  SHARE_SCALE,
  TIER_CREATOR_STATIC,
  V2_IX_DISCRIMINATORS,
  VAULT_V2_PROGRAM_ID,
  buildMintBasketIx,
  computeRequiredZapShares,
  decodeBasket,
  decodeProtocolConfig,
  decodeZapOrder,
  deriveConfigPda,
  encodeBool,
  encodeI64,
  encodeU64,
  type DecodedBasket,
  type V2DeploymentRegistry,
} from "@/lib/solana/vault-v2";

export const runtime = "nodejs";
export const maxDuration = 30;

const registry = registryJson as V2DeploymentRegistry;

const meta = (pubkey: PublicKey, isWritable = false, isSigner = false) => ({
  pubkey,
  isWritable,
  isSigner,
});

async function refreshBasketDepthCapOnChain(
  connection: Connection,
  operator: Keypair,
  configPda: PublicKey,
  basketPk: PublicKey,
  basket: DecodedBasket,
): Promise<{ signature: string; capWholeShares: number; impliedDepthCapUsd: number }> {
  const mintMap = new Map((registry.testMints ?? []).map((m) => [m.mint, m]));
  const mainnetMints = basket.constituents
    .map((c) => mintMap.get(c.mint)?.mainnetMint)
    .filter((x): x is string => Boolean(x));

  const priceLiq = new Map<string, { priceUsd: number; liqUsd: number }>();
  if (mainnetMints.length > 0 && isCoinGeckoConfigured()) {
    try {
      const multi = await fetchOnchainTokensMulti(mainnetMints);
      for (const [addr, info] of Object.entries(multi.tokens)) {
        if (info.priceUsd && info.priceUsd > 0) {
          priceLiq.set(addr, {
            priceUsd: info.priceUsd,
            liqUsd: Math.max(info.totalReserveUsd ?? 25_000, 25_000),
          });
        }
      }
    } catch {
      // fallback to reference
    }
  }

  const kNum = Number(basket.kScale) / Number(K_ONE);
  let navUsd = 0;
  const slices = basket.constituents.map((c) => {
    const m = mintMap.get(c.mint);
    const live = m?.mainnetMint ? priceLiq.get(m.mainnetMint) : undefined;
    const px = live?.priceUsd ?? m?.referencePriceUsd ?? 0.05;
    const liq = live?.liqUsd ?? 250_000;
    const usd = c.writtenOff ? 0 : (Number(c.baseUnits) / 10 ** c.decimals) * kNum * px;
    navUsd += usd;
    return { usd, liq };
  });
  if (navUsd <= 0) navUsd = 1.0;

  let minCapUsd = 250_000;
  for (const s of slices) {
    if (s.usd <= 0) continue;
    const w = s.usd / navUsd;
    minCapUsd = Math.min(minCapUsd, (0.02 * s.liq) / w);
  }
  const shareMintAcc = await connection.getAccountInfo(new PublicKey(basket.shareMint));
  const mintedSupplyRaw =
    shareMintAcc && shareMintAcc.data.length >= 44
      ? shareMintAcc.data.readBigUInt64LE(36)
      : 0n;
  const capWholeShares = computeSafeSupplyCapWholeShares({
    mintedSupplyRaw,
    pendingFeeSharesRaw: basket.pendingFeeShares,
    impliedDepthCapUsd: minCapUsd,
    navPerShareUsd: navUsd,
    minFloorWholeShares: 5_000,
  });
  const newSupplyCap = BigInt(capWholeShares) * SHARE_SCALE;

  const ix = new TransactionInstruction({
    programId: VAULT_V2_PROGRAM_ID,
    keys: [
      meta(operator.publicKey, false, true),
      meta(configPda, false, false),
      meta(basketPk, true, false),
      meta(new PublicKey(basket.shareMint), false, false),
    ],
    data: Buffer.concat([
      Buffer.from(V2_IX_DISCRIMINATORS.update_risk_params),
      encodeU64(newSupplyCap),
      encodeI64(86_400),
      encodeBool(false),
    ]),
  });

  const signature = await sendAndConfirmTransaction(
    connection,
    new Transaction().add(ix),
    [operator],
    { commitment: "confirmed" },
  );

  return {
    signature,
    capWholeShares,
    impliedDepthCapUsd: Math.round(minCapUsd),
  };
}

async function jitMintKeeperShares(
  connection: Connection,
  operator: Keypair,
  basketPk: PublicKey,
  basket: DecodedBasket,
  targetNetShares: bigint,
): Promise<string> {
  // Account for mint_fee_bps so net minted shares >= targetNetShares (minimum 1 whole share)
  const feeDenom = 10_000n - BigInt(basket.mintFeeBps);
  const grossNeeded = ((targetNetShares * 10_000n) / (feeDenom > 0n ? feeDenom : 10_000n)) + SHARE_SCALE;
  const grossShares = grossNeeded < SHARE_SCALE ? SHARE_SCALE : grossNeeded;

  const mintBuild = buildMintBasketIx({
    user: operator.publicKey,
    basket,
    grossShares,
  });

  // Top up operator constituent ATAs + ensure operator's share ATA exists BEFORE the v0 mint tx
  // (keeps AssociatedTokenProgram out of the 20-token v0 mint packet, saving ~70B so it fits <=1232B!)
  const shareMintPk = new PublicKey(basket.shareMint);
  const keeperShareAta = getAssociatedTokenAddressSync(shareMintPk, operator.publicKey);
  const fundIxs: TransactionInstruction[] = [
    createAssociatedTokenAccountIdempotentInstruction(
      operator.publicKey,
      keeperShareAta,
      operator.publicKey,
      shareMintPk,
    ),
  ];
  basket.constituents.forEach((c, idx) => {
    if (c.writtenOff) return;
    const req = mintBuild.requiredAmounts[idx];
    if (req <= 0n) return;
    const mintPk = new PublicKey(c.mint);
    const prog = c.isToken2022 ? TOKEN_2022_PROGRAM_ID : TOKEN_PROGRAM_ID;
    const keeperAta = getAssociatedTokenAddressSync(mintPk, operator.publicKey, false, prog);
    fundIxs.push(
      createAssociatedTokenAccountIdempotentInstruction(
        operator.publicKey,
        keeperAta,
        operator.publicKey,
        mintPk,
        prog,
      ),
      createMintToInstruction(
        mintPk,
        keeperAta,
        operator.publicKey,
        req + 1_000n,
        [],
        prog,
      ),
    );
  });

  for (let i = 0; i < fundIxs.length; i += 10) {
    await sendAndConfirmTransaction(
      connection,
      new Transaction().add(...fundIxs.slice(i, i + 10)),
      [operator],
      { commitment: "confirmed" },
    );
  }

  // Ensure every vault_ata on the target basket exists (handles any vault whose ATA init was interrupted)
  const vaultAtaKeys = basket.constituents.map((c) => new PublicKey(c.vaultAta));
  const existingVaultAtas = await getMultipleAccountsInfoChunked(connection, vaultAtaKeys, 100);
  const missingVaultAtaIxs: TransactionInstruction[] = [];
  basket.constituents.forEach((c, idx) => {
    if (existingVaultAtas[idx]) return;
    const prog = c.isToken2022 ? TOKEN_2022_PROGRAM_ID : TOKEN_PROGRAM_ID;
    missingVaultAtaIxs.push(
      createAssociatedTokenAccountIdempotentInstruction(
        operator.publicKey,
        new PublicKey(c.vaultAta),
        basketPk,
        new PublicKey(c.mint),
        prog,
      ),
    );
  });
  for (let i = 0; i < missingVaultAtaIxs.length; i += 8) {
    await sendAndConfirmTransaction(
      connection,
      new Transaction().add(...missingVaultAtaIxs.slice(i, i + 8)),
      [operator],
      { commitment: "confirmed" },
    );
  }

  // Use v0 + Keeper ALT (compresses keeper's 20 ATAs -> saves ~620B so ANY 5-20 coin custom vault fits <=1232B!)
  // plus basket/shared ALT when constituents > 8.
  const regBasket = (registry.baskets ?? []).find((b) => b.basketPda === basketPk.toBase58());
  const altAddresses = Array.from(
    new Set(
      [
        registry.keeperAltAddress,
        regBasket?.altAddress,
        registry.sharedMintAltAddress,
        (registry.baskets ?? []).find((b) => b.altAddress)?.altAddress,
      ].filter((x): x is string => Boolean(x)),
    ),
  );

  if (basket.constituents.length > 8 && altAddresses.length > 0) {
    // Ensure target basket's vault ATAs are indexed in the Keeper ALT so 20-coin v0 mints fit (~610B <= 1232B)
    if (registry.keeperAltAddress) {
      const kAltPk = new PublicKey(registry.keeperAltAddress);
      const kAltRes = await connection.getAddressLookupTable(kAltPk);
      if (kAltRes.value) {
        const existingSet = new Set(kAltRes.value.state.addresses.map((a) => a.toBase58()));
        const missingForAlt = [
          basketPk,
          shareMintPk,
          keeperShareAta,
          ...vaultAtaKeys,
        ].filter((pk) => !existingSet.has(pk.toBase58()));
        if (
          missingForAlt.length > 0 &&
          kAltRes.value.state.addresses.length + missingForAlt.length <= 255
        ) {
          for (let i = 0; i < missingForAlt.length; i += 20) {
            await sendAndConfirmTransaction(
              connection,
              new Transaction().add(
                AddressLookupTableProgram.extendLookupTable({
                  payer: operator.publicKey,
                  authority: operator.publicKey,
                  lookupTable: kAltPk,
                  addresses: missingForAlt.slice(i, i + 20),
                }),
              ),
              [operator],
              { commitment: "confirmed" },
            );
          }
          await new Promise((r) => setTimeout(r, 1_800));
        }
      }
    }

    const altResults = await Promise.all(
      altAddresses.map((addr) => connection.getAddressLookupTable(new PublicKey(addr))),
    );
    const tables: AddressLookupTableAccount[] = altResults
      .map((r) => r.value)
      .filter((t): t is AddressLookupTableAccount => t !== null);
    const bh = await connection.getLatestBlockhash("confirmed");
    const msg = new TransactionMessage({
      payerKey: operator.publicKey,
      recentBlockhash: bh.blockhash,
      instructions: [
        ComputeBudgetProgram.setComputeUnitLimit({ units: 450_000 }),
        mintBuild.ix,
      ],
    }).compileToV0Message(tables);
    const vtx = new VersionedTransaction(msg);
    vtx.sign([operator]);
    const sig = await connection.sendTransaction(vtx, { skipPreflight: false, maxRetries: 3 });
    await confirmSignatureHttp(connection, sig, bh.lastValidBlockHeight);
    return sig;
  }

  return sendAndConfirmTransaction(
    connection,
    new Transaction().add(...mintBuild.preIxs, mintBuild.ix),
    [operator],
    { commitment: "confirmed" },
  );
}

export async function POST(req: NextRequest) {
  const blocked = requestGuard(req, 30);
  if (blocked) return blocked;

  try {
    const body = (await boundedJson(req)) as {
      kind?: "fill-zap" | "refresh-cap";
      zapOrderPda?: unknown;
      basketPda?: unknown;
    };

    const operator = await loadOperatorKeypair();
    if (!operator) {
      return NextResponse.json(
        { error: "Devnet Risk & Zap Keeper signer is not configured." },
        { status: 503 },
      );
    }

    const connection = new Connection(
      process.env.SOLANA_RPC_URL ?? "https://api.devnet.solana.com",
      "confirmed",
    );
    if ((await connection.getGenesisHash()) !== DEVNET_GENESIS_HASH) {
      return NextResponse.json({ error: "RPC is not Solana devnet." }, { status: 503 });
    }

    const configPda = deriveConfigPda();
    const configAcc = await connection.getAccountInfo(configPda);
    if (!configAcc) {
      return NextResponse.json({ error: "ProtocolConfig not initialized." }, { status: 503 });
    }
    const cfg = decodeProtocolConfig(configAcc.data);

    if (body.kind === "refresh-cap") {
      if (typeof body.basketPda !== "string") {
        return NextResponse.json({ error: "Provide basketPda." }, { status: 400 });
      }
      const basketPk = new PublicKey(body.basketPda);
      const basketAcc = await connection.getAccountInfo(basketPk);
      if (!basketAcc || !basketAcc.owner.equals(VAULT_V2_PROGRAM_ID)) {
        return NextResponse.json({ error: "Basket not found." }, { status: 404 });
      }
      const basket = decodeBasket(basketPk, basketAcc.data);
      const refreshed = await refreshBasketDepthCapOnChain(
        connection,
        operator,
        configPda,
        basketPk,
        basket,
      );

      return NextResponse.json({
        ok: true,
        kind: "refresh-cap",
        signature: refreshed.signature,
        newSupplyCapShares: refreshed.capWholeShares,
        impliedDepthCapUsd: refreshed.impliedDepthCapUsd,
        validForSeconds: 86_400,
      });
    }

    // Default: fill an open SOL ZapOrder, JIT-minting shares when needed so EVERY user-created
    // index fills immediately AND accrues real 60% Creator Fee Shares on-chain!
    if (typeof body.zapOrderPda !== "string") {
      return NextResponse.json({ error: "Provide zapOrderPda." }, { status: 400 });
    }
    const zapPk = new PublicKey(body.zapOrderPda);
    const zapAcc = await connection.getAccountInfo(zapPk);
    if (!zapAcc || !zapAcc.owner.equals(VAULT_V2_PROGRAM_ID)) {
      return NextResponse.json(
        { error: "ZapOrder PDA not found or already filled." },
        { status: 404 },
      );
    }
    const zap = decodeZapOrder(zapPk, zapAcc.data);
    const basketPk = new PublicKey(zap.basket);
    const basketAcc = await connection.getAccountInfo(basketPk);
    if (!basketAcc) {
      return NextResponse.json({ error: "Target basket not found." }, { status: 404 });
    }
    let basket = decodeBasket(basketPk, basketAcc.data);
    const shareMintPk = new PublicKey(basket.shareMint);
    const buyerPk = new PublicKey(zap.buyer);
    const treasuryPk = new PublicKey(cfg.treasury);
    const hostPk = new PublicKey(zap.hostFeeRecipient);

    const nowSec = Math.floor(Date.now() / 1000);
    if (nowSec > basket.capExpiresAt - 120) {
      await refreshBasketDepthCapOnChain(connection, operator, configPda, basketPk, basket);
      const freshAcc = await connection.getAccountInfo(basketPk);
      if (freshAcc) basket = decodeBasket(basketPk, freshAcc.data);
    }

    const requiredShares = computeRequiredZapShares(
      zap.startSharesOut,
      zap.minSharesOut,
      zap.openedAt,
      zap.expiresAt,
      nowSec,
    );

    const fillerShareAta = getAssociatedTokenAddressSync(shareMintPk, operator.publicKey);
    const fillerAtaInfo = await connection.getAccountInfo(fillerShareAta);
    const fillerShareBal =
      fillerAtaInfo && fillerAtaInfo.data.length >= 72
        ? fillerAtaInfo.data.readBigUInt64LE(64)
        : 0n;

    let jitMintSignature: string | null = null;
    // Always JIT-mint on CreatorStatic vaults (so creators accrue 60% mint fee shares on every SOL Zap!)
    // or whenever keeper share inventory is below requiredShares.
    if (fillerShareBal < requiredShares || basket.tier === TIER_CREATOR_STATIC) {
      const deficit =
        fillerShareBal < requiredShares ? requiredShares - fillerShareBal : requiredShares;
      jitMintSignature = await jitMintKeeperShares(
        connection,
        operator,
        basketPk,
        basket,
        deficit,
      );
    }

    const buyerShareAta = getAssociatedTokenAddressSync(shareMintPk, buyerPk);

    const fillIx = new TransactionInstruction({
      programId: VAULT_V2_PROGRAM_ID,
      keys: [
        meta(operator.publicKey, true, true),
        meta(buyerPk, true, false),
        meta(treasuryPk, true, false),
        meta(hostPk, true, false),
        meta(configPda, false, false),
        meta(basketPk, false, false),
        meta(zapPk, true, false),
        meta(fillerShareAta, true, false),
        meta(buyerShareAta, true, false),
        meta(TOKEN_PROGRAM_ID, false, false),
      ],
      data: Buffer.concat([
        Buffer.from(V2_IX_DISCRIMINATORS.fill_zap_order),
        encodeU64(requiredShares),
      ]),
    });

    const tx = new Transaction().add(
      ComputeBudgetProgram.setComputeUnitLimit({ units: 250_000 }),
      createAssociatedTokenAccountIdempotentInstruction(
        operator.publicKey,
        buyerShareAta,
        buyerPk,
        shareMintPk,
      ),
      fillIx,
    );

    const sig = await sendAndConfirmTransaction(connection, tx, [operator], {
      commitment: "confirmed",
    });

    return NextResponse.json({
      ok: true,
      filled: true,
      signature: sig,
      jitMintSignature,
      sharesDelivered: requiredShares.toString(),
      lamportsEscrowed: zap.lamportsEscrowed.toString(),
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Keeper execution failed on devnet.",
      },
      { status: 503 },
    );
  }
}
