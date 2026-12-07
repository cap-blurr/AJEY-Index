import { NextRequest, NextResponse } from "next/server";
import { readFile } from "node:fs/promises";
import { Connection, Keypair, PublicKey, Transaction } from "@solana/web3.js";
import {
  TOKEN_2022_PROGRAM_ID,
  TOKEN_PROGRAM_ID,
  createAssociatedTokenAccountIdempotentInstruction,
  createMintToInstruction,
  getAssociatedTokenAddressSync,
} from "@solana/spl-token";
import { boundedJson, requestGuard } from "@/lib/server/http";
import {
  DEVNET_GENESIS_HASH,
  SHARE_SCALE,
  VAULT_V2_PROGRAM_ID,
  computeConstituentAmount,
  decodeBasket,
} from "@/lib/solana/vault-v2";

export const runtime = "nodejs";
export const maxDuration = 30;

async function loadOperatorKeypair(): Promise<Keypair | null> {
  if (process.env.DEVNET_OPERATOR_SECRET) {
    const parsed = JSON.parse(process.env.DEVNET_OPERATOR_SECRET);
    if (Array.isArray(parsed) && parsed.length === 64) {
      return Keypair.fromSecretKey(Uint8Array.from(parsed));
    }
  }
  try {
    const raw = JSON.parse(await readFile("protocol/.keys/devnet-operator.json", "utf8"));
    return Keypair.fromSecretKey(Uint8Array.from(raw));
  } catch {
    return null;
  }
}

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
    const latest = await connection.getLatestBlockhash("confirmed");
    const transactions: string[] = [];

    // Chunk into batches of 6 constituents so each partial-signed tx stays well below 1232B
    const CHUNK = 6;
    for (let i = 0; i < activeSpecs.length; i += CHUNK) {
      const slice = activeSpecs.slice(i, i + CHUNK);
      const tx = new Transaction();
      for (const c of slice) {
        const mintPk = new PublicKey(c.mint);
        const prog = c.isToken2022 ? TOKEN_2022_PROGRAM_ID : TOKEN_PROGRAM_ID;
        const dest = getAssociatedTokenAddressSync(mintPk, owner, false, prog);
        const needed =
          computeConstituentAmount(grossShares, c.baseUnits, basket.kScale, true) * 2n +
          1_000n;
        tx.add(
          createAssociatedTokenAccountIdempotentInstruction(
            owner,
            dest,
            owner,
            mintPk,
            prog,
          ),
        );
        tx.add(
          createMintToInstruction(
            mintPk,
            dest,
            operator.publicKey,
            needed,
            [],
            prog,
          ),
        );
      }
      tx.feePayer = owner;
      tx.recentBlockhash = latest.blockhash;
      tx.partialSign(operator);
      transactions.push(
        tx.serialize({ requireAllSignatures: false }).toString("base64"),
      );
    }

    return NextResponse.json(
      {
        network: "devnet",
        transactions,
        lastValidBlockHeight: latest.lastValidBlockHeight,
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
            : "Unable to prepare devnet faucet batch.",
      },
      { status: 503 },
    );
  }
}
