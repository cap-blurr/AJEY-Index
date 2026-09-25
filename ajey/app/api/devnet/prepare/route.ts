import { NextRequest, NextResponse } from "next/server";
import {
  Connection,
  Keypair,
  PublicKey,
  Transaction,
  TransactionInstruction,
} from "@solana/web3.js";
import {
  createAssociatedTokenAccountIdempotentInstruction,
  createMintToInstruction,
  getAssociatedTokenAddressSync,
} from "@solana/spl-token";
import { createHash } from "node:crypto";
import registry from "@/config/devnet.json";
const config = registry as Omit<typeof registry, "components"> & {
  components: { mint: string }[];
};
import { boundedJson, requestGuard } from "@/lib/server/http";
export const runtime = "nodejs";
export const maxDuration = 30;
// Only fixed devnet templates are signed. Never accept a client-supplied transaction.
export async function POST(req: NextRequest) {
  const guarded = requestGuard(req, 12);
  if (guarded) return guarded;
  try {
    if (
      config.status !== "deployed" ||
      process.env.AJEY_TRANSACTIONS_ENABLED !== "true" ||
      !process.env.DEVNET_OPERATOR_SECRET
    )
      return NextResponse.json(
        { error: "The devnet operator is not enabled." },
        { status: 503 },
      );
    const body = (await boundedJson(req)) as {
      address?: unknown;
      kind?: unknown;
    };
    if (
      !body ||
      typeof body.address !== "string" ||
      typeof body.kind !== "string" ||
      !["faucet", "nav"].includes(body.kind)
    )
      return NextResponse.json({ error: "Invalid request." }, { status: 400 });
    const owner = new PublicKey(body.address);
    if (!PublicKey.isOnCurve(owner.toBytes()))
      return NextResponse.json(
        { error: "Use a wallet address." },
        { status: 400 },
      );
    const secret = JSON.parse(process.env.DEVNET_OPERATOR_SECRET);
    if (!Array.isArray(secret) || secret.length !== 64)
      throw new Error("Invalid operator configuration");
    const operator = Keypair.fromSecretKey(Uint8Array.from(secret));
    const connection = new Connection(
      process.env.SOLANA_RPC_URL ?? "https://api.devnet.solana.com",
      "confirmed",
    );
    if (
      (await connection.getGenesisHash()) !==
      "EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG"
    )
      throw new Error("RPC is not devnet");
    const tx = new Transaction();
    if (body.kind === "faucet") {
      for (const mintAddress of [
        ...config.components.map((c) => c.mint),
        config.loanMint,
      ]) {
        if (!mintAddress) throw new Error("Incomplete registry");
        const mint = new PublicKey(mintAddress);
        const destination = getAssociatedTokenAddressSync(mint, owner);
        tx.add(
          createAssociatedTokenAccountIdempotentInstruction(
            owner,
            destination,
            owner,
            mint,
          ),
        );
        tx.add(
          createMintToInstruction(
            mint,
            destination,
            operator.publicKey,
            1000n * 1_000_000n,
          ),
        );
      }
    } else {
      if (!config.market) throw new Error("Incomplete registry");
      const amount = Buffer.alloc(8);
      amount.writeBigUInt64LE(1_000_000n);
      tx.add(
        new TransactionInstruction({
          programId: new PublicKey(config.programId),
          keys: [
            { pubkey: operator.publicKey, isWritable: false, isSigner: true },
            {
              pubkey: new PublicKey(config.market),
              isWritable: true,
              isSigner: false,
            },
          ],
          data: Buffer.concat([
            createHash("sha256")
              .update("global:update_nav")
              .digest()
              .subarray(0, 8),
            amount,
            Buffer.alloc(8),
          ]),
        }),
      );
    }
    const blockhash = await connection.getLatestBlockhash();
    tx.feePayer = owner;
    tx.recentBlockhash = blockhash.blockhash;
    tx.partialSign(operator);
    return NextResponse.json(
      {
        transaction: tx
          .serialize({ requireAllSignatures: false })
          .toString("base64"),
        ...blockhash,
        network: "devnet",
        kind: body.kind,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    console.error(
      "Devnet prepare failed:",
      error instanceof Error ? error.message : "unknown",
    );
    return NextResponse.json(
      {
        error:
          "Unable to prepare the devnet transaction. Check the operator and RPC configuration.",
      },
      { status: 503 },
    );
  }
}
