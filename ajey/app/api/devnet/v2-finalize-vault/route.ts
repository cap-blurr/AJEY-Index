import { NextRequest, NextResponse } from "next/server";
import {
  AddressLookupTableProgram,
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
} from "@solana/spl-token";
import registryJson from "@/config/devnet-v2.json";
import { loadOperatorKeypair } from "@/lib/server/devnet-operator";
import { boundedJson, requestGuard } from "@/lib/server/http";
import {
  getMultipleAccountsInfoChunked,
  sendAndConfirmServerTxHttp,
} from "@/lib/solana/tx-executor";
import {
  DEVNET_GENESIS_HASH,
  VAULT_V2_PROGRAM_ID,
  decodeBasket,
  type V2DeploymentRegistry,
} from "@/lib/solana/vault-v2";

const registry = registryJson as V2DeploymentRegistry;

export const runtime = "nodejs";
export const maxDuration = 30;

/**
 * Permissionlessly initializes any missing `vault_ata` token accounts for a freshly created
 * `ajey_vault_v2` Basket PDA on Devnet so custom 5-20 coin launches only require 1 user wallet
 * signature instead of 2-4 sequential signing popups.
 */
export async function POST(req: NextRequest) {
  const blocked = requestGuard(req, 15);
  if (blocked) return blocked;

  try {
    const body = (await boundedJson(req)) as { basketPda?: unknown };
    if (!body || typeof body.basketPda !== "string") {
      return NextResponse.json({ error: "Provide basketPda." }, { status: 400 });
    }

    let basketPk: PublicKey;
    try {
      basketPk = new PublicKey(body.basketPda);
    } catch {
      return NextResponse.json({ error: "Invalid basketPda." }, { status: 400 });
    }

    const operator = await loadOperatorKeypair();
    if (!operator) {
      return NextResponse.json(
        { error: "Devnet operator signer is not configured." },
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
      return NextResponse.json(
        { error: "Vault PDA not found on Solana devnet." },
        { status: 404 },
      );
    }

    const basket = decodeBasket(basketPk, basketAcc.data);
    const ataKeys = basket.constituents.map((c) => new PublicKey(c.vaultAta));
    const existing = await getMultipleAccountsInfoChunked(connection, ataKeys, 100);
    const initializedBefore = existing.filter(Boolean).length;

    const createIxs: TransactionInstruction[] = [];
    basket.constituents.forEach((c, idx) => {
      if (existing[idx]) return;
      const prog = c.isToken2022 ? TOKEN_2022_PROGRAM_ID : TOKEN_PROGRAM_ID;
      createIxs.push(
        createAssociatedTokenAccountIdempotentInstruction(
          operator.publicKey,
          new PublicKey(c.vaultAta),
          basketPk,
          new PublicKey(c.mint),
          prog,
        ),
      );
    });

    const ataBatches: TransactionInstruction[][] = [];
    const CHUNK = 8;
    for (let i = 0; i < createIxs.length; i += CHUNK) {
      ataBatches.push(createIxs.slice(i, i + CHUNK));
    }
    const ataSigs = await Promise.all(
      ataBatches.map((batch) =>
        sendAndConfirmServerTxHttp(
          connection,
          new Transaction().add(
            ComputeBudgetProgram.setComputeUnitLimit({ units: 350_000 }),
            ...batch,
          ),
          [operator],
        ),
      ),
    );
    const signatures: string[] = [...ataSigs];

    // For 9-20 coin custom vaults, register basket PDA + share mint + vault ATAs in the Keeper ALT
    // so both Keeper JIT Zaps (~560B) and direct User Atomic Mints (~1,223B) fit <= 1,232B!
    let altExtendedCount = 0;
    if (basket.constituents.length > 8 && registry.keeperAltAddress) {
      try {
        const altPk = new PublicKey(registry.keeperAltAddress);
        const altRes = await connection.getAddressLookupTable(altPk);
        if (altRes.value) {
          const existingSet = new Set(
            altRes.value.state.addresses.map((a) => a.toBase58()),
          );
          const desired = [
            basketPk,
            new PublicKey(basket.shareMint),
            ...ataKeys,
          ].filter((pk) => !existingSet.has(pk.toBase58()));

          if (
            desired.length > 0 &&
            altRes.value.state.addresses.length + desired.length <= 255
          ) {
            for (let i = 0; i < desired.length; i += 20) {
              const extSig = await sendAndConfirmServerTxHttp(
                connection,
                new Transaction().add(
                  AddressLookupTableProgram.extendLookupTable({
                    payer: operator.publicKey,
                    authority: operator.publicKey,
                    lookupTable: altPk,
                    addresses: desired.slice(i, i + 20),
                  }),
                ),
                [operator],
              );
              signatures.push(extSig);
            }
            altExtendedCount = desired.length;
            // Allow 1-2 Solana slots warmup so newly extended ALT indices are immediately usable in v0 txs
            await new Promise((r) => setTimeout(r, 1_200));
          }
        }
      } catch {
        // Non-fatal; v2-zap-fill can retry ALT extension on first Zap
      }
    }

    return NextResponse.json({
      ok: true,
      basketPda: basketPk.toBase58(),
      totalConstituents: basket.constituents.length,
      initializedBefore,
      initializedCreated: createIxs.length,
      altExtendedCount,
      ready: true,
      signatures,
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Failed to initialize vault token accounts on devnet.",
      },
      { status: 503 },
    );
  }
}
