import { NextRequest, NextResponse } from "next/server";
import {
  ComputeBudgetProgram,
  Connection,
  PublicKey,
  SystemProgram,
  Transaction,
} from "@solana/web3.js";
import {
  createAssociatedTokenAccountIdempotentInstruction,
  createTransferInstruction,
  getAssociatedTokenAddressSync,
} from "@solana/spl-token";
import { loadOperatorKeypair } from "@/lib/server/devnet-operator";
import { boundedJson, requestGuard } from "@/lib/server/http";
import {
  computeLiveBasketNavAndSol,
  unwindKeeperSharesOnChain,
} from "@/lib/server/v2-unwind";
import {
  DEVNET_GENESIS_HASH,
  SHARE_SCALE,
  TIER_CREATOR_STATIC,
  VAULT_V2_PROGRAM_ID,
  buildDistributeFeesIx,
  decodeBasket,
  decodeProtocolConfig,
  deriveConfigPda,
} from "@/lib/solana/vault-v2";

export const runtime = "nodejs";
export const maxDuration = 30;

const MIN_RESERVE_BUFFER_LAMPORTS = 50_000_000n;

export async function POST(req: NextRequest) {
  const blocked = requestGuard(req, 30);
  if (blocked) return blocked;

  try {
    const body = (await boundedJson(req)) as {
      phase?: "prepare" | "settle";
      basketPda?: unknown;
      creator?: unknown;
      claimSignature?: unknown;
    };

    const operator = await loadOperatorKeypair();
    if (!operator) {
      return NextResponse.json(
        { error: "Devnet SOL Fee Reserve Keeper is not configured." },
        { status: 503 },
      );
    }

    if (typeof body.basketPda !== "string") {
      return NextResponse.json({ error: "Provide basketPda." }, { status: 400 });
    }

    const connection = new Connection(
      process.env.SOLANA_RPC_URL ?? "https://api.devnet.solana.com",
      "confirmed",
    );
    if ((await connection.getGenesisHash()) !== DEVNET_GENESIS_HASH) {
      return NextResponse.json({ error: "RPC is not Solana devnet." }, { status: 503 });
    }

    const basketPk = new PublicKey(body.basketPda);
    const [basketAcc, cfgAcc] = await Promise.all([
      connection.getAccountInfo(basketPk),
      connection.getAccountInfo(deriveConfigPda()),
    ]);
    if (!basketAcc || !basketAcc.owner.equals(VAULT_V2_PROGRAM_ID)) {
      return NextResponse.json({ error: "Vault not found on Solana devnet." }, { status: 404 });
    }
    if (!cfgAcc) {
      return NextResponse.json({ error: "ProtocolConfig not initialized." }, { status: 503 });
    }

    const basket = decodeBasket(basketPk, basketAcc.data);
    const cfg = decodeProtocolConfig(cfgAcc.data);

    // PHASE 2: After atomic SOL fee claim confirms, unwind Keeper fee shares if >= 1 whole share
    if (body.phase === "settle") {
      if (typeof body.claimSignature !== "string" || body.claimSignature.length < 32) {
        return NextResponse.json({ error: "Provide confirmed claimSignature." }, { status: 400 });
      }
      const st = (
        await connection.getSignatureStatuses([body.claimSignature], {
          searchTransactionHistory: true,
        })
      ).value[0];
      if (!st || st.err) {
        return NextResponse.json(
          { error: "Fee claim transaction is not confirmed yet." },
          { status: 409 },
        );
      }
      const unwound = await unwindKeeperSharesOnChain(connection, operator, basket);
      return NextResponse.json({
        ok: true,
        phase: "settle",
        ...unwound,
      });
    }

    // PHASE 1: Build atomic 1-signature tx that settles on-chain `distribute_fees` AND pays
    // the creator's 60% share directly in SOL (leaving 0 leftover fee shares in creator's wallet).
    if (typeof body.creator !== "string") {
      return NextResponse.json({ error: "Provide creator wallet address." }, { status: 400 });
    }
    const creatorPk = new PublicKey(body.creator);

    if (basket.tier !== TIER_CREATOR_STATIC) {
      return NextResponse.json(
        { error: "Flagship protocol vaults route 100% of fees to the Cold Treasury." },
        { status: 400 },
      );
    }
    if (basket.creator !== creatorPk.toBase58()) {
      return NextResponse.json(
        { error: "Connect the creator wallet that launched this index to claim SOL fees." },
        { status: 403 },
      );
    }
    if (basket.pendingFeeShares <= 0n) {
      return NextResponse.json(
        { error: "No pending creator fees available to claim on this index yet." },
        { status: 400 },
      );
    }

    const creatorShares =
      (basket.pendingFeeShares * BigInt(cfg.creatorFeeShareBps)) / 10_000n;
    if (creatorShares <= 0n) {
      return NextResponse.json(
        { error: "Pending fee balance is below the minimum claimable threshold." },
        { status: 400 },
      );
    }

    const [quote, keeperLamports] = await Promise.all([
      computeLiveBasketNavAndSol(basket),
      connection.getBalance(operator.publicKey, "confirmed"),
    ]);

    const creatorUsd = (Number(creatorShares) / Number(SHARE_SCALE)) * quote.navPerShareUsd;
    const creatorSol = creatorUsd / quote.solPriceUsd;
    const creatorSolLamports = BigInt(Math.max(1_000, Math.round(creatorSol * 1_000_000_000)));

    if (BigInt(keeperLamports) < creatorSolLamports + MIN_RESERVE_BUFFER_LAMPORTS) {
      return NextResponse.json(
        { error: "Devnet SOL fee reserve is currently low — top up the Keeper reserve." },
        { status: 503 },
      );
    }

    const shareMintPk = new PublicKey(basket.shareMint);
    const treasuryPk = new PublicKey(cfg.treasury);
    const creatorShareAta = getAssociatedTokenAddressSync(shareMintPk, creatorPk);
    const keeperShareAta = getAssociatedTokenAddressSync(shareMintPk, operator.publicKey);

    const { ix: distributeIx, preIxs } = buildDistributeFeesIx({
      caller: operator.publicKey,
      basket,
      treasury: treasuryPk,
    });

    const latest = await connection.getLatestBlockhash("confirmed");
    const tx = new Transaction({
      feePayer: creatorPk,
      blockhash: latest.blockhash,
      lastValidBlockHeight: latest.lastValidBlockHeight,
    }).add(
      ComputeBudgetProgram.setComputeUnitLimit({ units: 260_000 }),
      ...preIxs,
      createAssociatedTokenAccountIdempotentInstruction(
        operator.publicKey,
        keeperShareAta,
        operator.publicKey,
        shareMintPk,
      ),
      distributeIx,
      createTransferInstruction(creatorShareAta, keeperShareAta, creatorPk, creatorShares),
      SystemProgram.transfer({
        fromPubkey: operator.publicKey,
        toPubkey: creatorPk,
        lamports: creatorSolLamports,
      }),
    );

    tx.partialSign(operator);

    const transactionBase64 = tx
      .serialize({ requireAllSignatures: false, verifySignatures: false })
      .toString("base64");

    return NextResponse.json({
      ok: true,
      phase: "prepare",
      transactionBase64,
      lastValidBlockHeight: latest.lastValidBlockHeight,
      creatorSol: Number((Number(creatorSolLamports) / 1e9).toFixed(6)),
      creatorSolLamports: creatorSolLamports.toString(),
      creatorUsd: Number(creatorUsd.toFixed(4)),
      pendingSharesSettled: basket.pendingFeeShares.toString(),
      solPriceUsd: Number(quote.solPriceUsd.toFixed(2)),
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Unable to prepare creator SOL fee claim.",
      },
      { status: 503 },
    );
  }
}
