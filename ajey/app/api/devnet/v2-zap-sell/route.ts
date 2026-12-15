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
  VAULT_V2_PROGRAM_ID,
  decodeBasket,
} from "@/lib/solana/vault-v2";

export const runtime = "nodejs";
export const maxDuration = 30;

const MIN_RESERVE_BUFFER_LAMPORTS = 50_000_000n; // keep 0.05 SOL rent/gas buffer on Keeper
const MIN_SELL_SHARES_RAW = 100_000n; // allow down to 0.1 share so users never get stuck with dust

export async function POST(req: NextRequest) {
  const blocked = requestGuard(req, 30);
  if (blocked) return blocked;

  try {
    const body = (await boundedJson(req)) as {
      phase?: "prepare" | "unwind";
      basketPda?: unknown;
      seller?: unknown;
      sharesRaw?: unknown;
      sellSignature?: unknown;
    };

    const operator = await loadOperatorKeypair();
    if (!operator) {
      return NextResponse.json(
        { error: "Devnet Liquidity Unwind Keeper is not configured." },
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
    const basketAcc = await connection.getAccountInfo(basketPk);
    if (!basketAcc || !basketAcc.owner.equals(VAULT_V2_PROGRAM_ID)) {
      return NextResponse.json({ error: "Vault not found on Solana devnet." }, { status: 404 });
    }
    const basket = decodeBasket(basketPk, basketAcc.data);

    // PHASE 2: Unwind shares on-chain after the atomic Sell-for-SOL transaction confirms.
    // Burns redeemed shares via `burn_for_claim`, unlocks underlying coins held in trust, and accrues redeem fees.
    if (body.phase === "unwind") {
      if (typeof body.sellSignature !== "string" || body.sellSignature.length < 32) {
        return NextResponse.json({ error: "Provide confirmed sellSignature." }, { status: 400 });
      }
      const statusRes = await connection.getSignatureStatuses([body.sellSignature], {
        searchTransactionHistory: true,
      });
      const st = statusRes.value[0];
      if (!st || st.err) {
        return NextResponse.json(
          { error: "Sell transaction is not confirmed on-chain yet." },
          { status: 409 },
        );
      }

      const unwound = await unwindKeeperSharesOnChain(connection, operator, basket);
      return NextResponse.json({
        ok: true,
        phase: "unwind",
        ...unwound,
      });
    }

    // PHASE 1: Prepare atomic 1-signature Sell-for-SOL transaction (co-signed by Keeper + Seller)
    if (typeof body.seller !== "string") {
      return NextResponse.json({ error: "Provide seller wallet address." }, { status: 400 });
    }
    const sellerPk = new PublicKey(body.seller);

    let sharesRaw: bigint;
    try {
      sharesRaw = BigInt(String(body.sharesRaw ?? "0"));
    } catch {
      return NextResponse.json({ error: "Invalid sharesRaw value." }, { status: 400 });
    }

    if (sharesRaw < MIN_SELL_SHARES_RAW) {
      return NextResponse.json(
        { error: "Minimum sell amount is 0.1 shares." },
        { status: 400 },
      );
    }

    const shareMintPk = new PublicKey(basket.shareMint);
    const sellerShareAta = getAssociatedTokenAddressSync(shareMintPk, sellerPk);
    const keeperShareAta = getAssociatedTokenAddressSync(shareMintPk, operator.publicKey);

    const [sellerAtaInfo, keeperLamports, quote] = await Promise.all([
      connection.getAccountInfo(sellerShareAta),
      connection.getBalance(operator.publicKey, "confirmed"),
      computeLiveBasketNavAndSol(basket),
    ]);

    const sellerBalance =
      sellerAtaInfo && sellerAtaInfo.data.length >= 72
        ? sellerAtaInfo.data.readBigUInt64LE(64)
        : 0n;
    if (sellerBalance < sharesRaw) {
      return NextResponse.json(
        {
          error: `Insufficient ${basket.symbol} balance. You hold ${(Number(sellerBalance) / Number(SHARE_SCALE)).toFixed(4)} shares.`,
        },
        { status: 400 },
      );
    }

    const sharesUi = Number(sharesRaw) / Number(SHARE_SCALE);
    const grossUsd = sharesUi * quote.navPerShareUsd;
    const feeRate = Math.max(0, basket.redeemFeeBps) / 10_000;
    const feeUsd = grossUsd * feeRate;
    const netUsd = Math.max(0, grossUsd - feeUsd);

    const grossSol = grossUsd / quote.solPriceUsd;
    const feeSol = feeUsd / quote.solPriceUsd;
    const netSol = netUsd / quote.solPriceUsd;
    const netSolLamports = BigInt(Math.max(1_000, Math.round(netSol * 1_000_000_000)));

    const availLamports = BigInt(keeperLamports);
    if (availLamports < netSolLamports + MIN_RESERVE_BUFFER_LAMPORTS) {
      const maxSolAvail = Number(availLamports > MIN_RESERVE_BUFFER_LAMPORTS ? availLamports - MIN_RESERVE_BUFFER_LAMPORTS : 0n) / 1e9;
      return NextResponse.json(
        {
          error: `Devnet SOL unwind reserve currently holds ${maxSolAvail.toFixed(3)} SOL. Sell a smaller slice or top up the Devnet Keeper reserve.`,
        },
        { status: 503 },
      );
    }

    const latest = await connection.getLatestBlockhash("confirmed");
    const tx = new Transaction({
      feePayer: sellerPk,
      blockhash: latest.blockhash,
      lastValidBlockHeight: latest.lastValidBlockHeight,
    }).add(
      ComputeBudgetProgram.setComputeUnitLimit({ units: 140_000 }),
      createAssociatedTokenAccountIdempotentInstruction(
        operator.publicKey,
        keeperShareAta,
        operator.publicKey,
        shareMintPk,
      ),
      createTransferInstruction(sellerShareAta, keeperShareAta, sellerPk, sharesRaw),
      SystemProgram.transfer({
        fromPubkey: operator.publicKey,
        toPubkey: sellerPk,
        lamports: netSolLamports,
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
      sharesRaw: sharesRaw.toString(),
      navPerShareUsd: Number(quote.navPerShareUsd.toFixed(4)),
      solPriceUsd: Number(quote.solPriceUsd.toFixed(2)),
      redeemFeeBps: basket.redeemFeeBps,
      grossSol: Number(grossSol.toFixed(6)),
      feeSol: Number(feeSol.toFixed(6)),
      netSolOut: Number((Number(netSolLamports) / 1e9).toFixed(6)),
      netSolLamports: netSolLamports.toString(),
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Unable to prepare SOL sell settlement.",
      },
      { status: 503 },
    );
  }
}
