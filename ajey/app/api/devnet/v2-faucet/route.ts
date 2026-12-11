import { NextRequest, NextResponse } from "next/server";
import {
  ComputeBudgetProgram,
  Connection,
  PublicKey,
  Transaction,
  TransactionInstruction,
} from "@solana/web3.js";
import {
  TOKEN_2022_PROGRAM_ID,
  TOKEN_PROGRAM_ID,
  createAssociatedTokenAccountIdempotentInstruction,
  createMintToInstruction,
  getAssociatedTokenAddressSync,
} from "@solana/spl-token";
import { loadOperatorKeypair } from "@/lib/server/devnet-operator";
import { boundedJson, requestGuard } from "@/lib/server/http";
import {
  getMultipleAccountsInfoChunked,
  packInstructionGroups,
  sendAndConfirmServerTxHttp,
} from "@/lib/solana/tx-executor";
import {
  DEVNET_GENESIS_HASH,
  SHARE_SCALE,
  VAULT_V2_PROGRAM_ID,
  computeConstituentAmount,
  decodeBasket,
} from "@/lib/solana/vault-v2";

export const runtime = "nodejs";
export const maxDuration = 30;

export async function POST(req: NextRequest) {
  const blocked = requestGuard(req, 15);
  if (blocked) return blocked;

  try {
    const body = (await boundedJson(req)) as {
      address?: unknown;
      basketPda?: unknown;
      sharesTarget?: unknown;
    };
    if (
      !body ||
      typeof body.address !== "string" ||
      typeof body.basketPda !== "string"
    ) {
      return NextResponse.json({ error: "Provide address and basketPda." }, { status: 400 });
    }

    const owner = new PublicKey(body.address);
    const basketPk = new PublicKey(body.basketPda);
    if (!PublicKey.isOnCurve(owner.toBytes())) {
      return NextResponse.json({ error: "Invalid wallet address." }, { status: 400 });
    }

    const operator = await loadOperatorKeypair();
    if (!operator) {
      return NextResponse.json(
        { error: "Devnet faucet operator signer is not configured." },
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

    const basketAcc = await connection.getAccountInfo(basketPk);
    if (!basketAcc || !basketAcc.owner.equals(VAULT_V2_PROGRAM_ID)) {
      return NextResponse.json({ error: "Basket PDA not found on devnet." }, { status: 404 });
    }
    const basket = decodeBasket(basketPk, basketAcc.data);
    const sharesCount = Math.max(
      10,
      Math.min(500, Number(body.sharesTarget) || 50),
    );
    const grossShares = BigInt(sharesCount) * SHARE_SCALE;

    const activeSpecs = basket.constituents.filter((c) => !c.writtenOff);
    const destAtas = activeSpecs.map((c) =>
      getAssociatedTokenAddressSync(
        new PublicKey(c.mint),
        owner,
        false,
        c.isToken2022 ? TOKEN_2022_PROGRAM_ID : TOKEN_PROGRAM_ID,
      ),
    );
    const existingAtas = await getMultipleAccountsInfoChunked(connection, destAtas, 100);

    const ixGroups: TransactionInstruction[][] = [];
    activeSpecs.forEach((c, idx) => {
      const mintPk = new PublicKey(c.mint);
      const prog = c.isToken2022 ? TOKEN_2022_PROGRAM_ID : TOKEN_PROGRAM_ID;
      const dest = destAtas[idx];
      const needed =
        computeConstituentAmount(grossShares, c.baseUnits, basket.kScale, true) * 2n +
        1_000n;
      const group: TransactionInstruction[] = [];
      if (!existingAtas[idx]) {
        group.push(
          createAssociatedTokenAccountIdempotentInstruction(
            operator.publicKey,
            dest,
            owner,
            mintPk,
            prog,
          ),
        );
      }
      group.push(
        createMintToInstruction(
          mintPk,
          dest,
          operator.publicKey,
          needed,
          [],
          prog,
        ),
      );
      ixGroups.push(group);
    });

    // Execute 100% server-side in parallel batches without splitting [CreateATA, MintTo] pairs (0 wallet popups!)
    const batches = packInstructionGroups(ixGroups, 10);

    const signatures = await Promise.all(
      batches.map((batch) => {
        const tx = new Transaction().add(
          ComputeBudgetProgram.setComputeUnitLimit({ units: 350_000 }),
          ...batch,
        );
        return sendAndConfirmServerTxHttp(connection, tx, [operator]);
      }),
    );

    return NextResponse.json(
      {
        ok: true,
        fundedOnServer: true,
        network: "devnet",
        signatures,
        constituentsFunded: activeSpecs.length,
        sharesFundedApprox: sharesCount * 2,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Unable to fund devnet faucet constituents.",
      },
      { status: 503 },
    );
  }
}
