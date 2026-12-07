import { NextRequest, NextResponse } from "next/server";
import { readFile } from "node:fs/promises";
import {
  ComputeBudgetProgram,
  Connection,
  Keypair,
  PublicKey,
  Transaction,
  TransactionInstruction,
  sendAndConfirmTransaction,
} from "@solana/web3.js";
import {
  TOKEN_PROGRAM_ID,
  createAssociatedTokenAccountIdempotentInstruction,
  getAssociatedTokenAddressSync,
} from "@solana/spl-token";
import registryJson from "@/config/devnet-v2.json";
import { isCoinGeckoConfigured } from "@/lib/coingecko/client";
import { fetchOnchainTokensMulti } from "@/lib/coingecko/endpoints";
import { boundedJson, requestGuard } from "@/lib/server/http";
import {
  DEVNET_GENESIS_HASH,
  K_ONE,
  SHARE_SCALE,
  V2_IX_DISCRIMINATORS,
  VAULT_V2_PROGRAM_ID,
  computeRequiredZapShares,
  decodeBasket,
  decodeProtocolConfig,
  decodeZapOrder,
  deriveConfigPda,
  encodeBool,
  encodeI64,
  encodeU64,
  type V2DeploymentRegistry,
} from "@/lib/solana/vault-v2";

export const runtime = "nodejs";
export const maxDuration = 30;

const registry = registryJson as V2DeploymentRegistry;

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

const meta = (pubkey: PublicKey, isWritable = false, isSigner = false) => ({
  pubkey,
  isWritable,
  isSigner,
});

export async function POST(req: NextRequest) {
  const blocked = requestGuard(req, 20);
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

      // Compute CoinGecko 2% pool-depth cap in shares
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
      const capWholeShares = Math.max(1_000, Math.round(minCapUsd / navUsd));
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

      const sig = await sendAndConfirmTransaction(
        connection,
        new Transaction().add(ix),
        [operator],
        { commitment: "confirmed" },
      );

      return NextResponse.json({
        ok: true,
        kind: "refresh-cap",
        signature: sig,
        newSupplyCapShares: capWholeShares,
        impliedDepthCapUsd: Math.round(minCapUsd),
        validForSeconds: 86_400,
      });
    }

    // Default: fill an open SOL ZapOrder from keeper share inventory
    if (typeof body.zapOrderPda !== "string") {
      return NextResponse.json({ error: "Provide zapOrderPda." }, { status: 400 });
    }
    const zapPk = new PublicKey(body.zapOrderPda);
    const zapAcc = await connection.getAccountInfo(zapPk);
    if (!zapAcc || !zapAcc.owner.equals(VAULT_V2_PROGRAM_ID)) {
      return NextResponse.json({ error: "ZapOrder PDA not found or already filled." }, { status: 404 });
    }
    const zap = decodeZapOrder(zapPk, zapAcc.data);
    const basketPk = new PublicKey(zap.basket);
    const basketAcc = await connection.getAccountInfo(basketPk);
    if (!basketAcc) {
      return NextResponse.json({ error: "Target basket not found." }, { status: 404 });
    }
    const basket = decodeBasket(basketPk, basketAcc.data);
    const shareMintPk = new PublicKey(basket.shareMint);
    const buyerPk = new PublicKey(zap.buyer);
    const treasuryPk = new PublicKey(cfg.treasury);
    const hostPk = new PublicKey(zap.hostFeeRecipient);

    const nowSec = Math.floor(Date.now() / 1000);
    const requiredShares = computeRequiredZapShares(
      zap.startSharesOut,
      zap.minSharesOut,
      zap.openedAt,
      zap.expiresAt,
      nowSec,
    );

    const fillerShareAta = getAssociatedTokenAddressSync(shareMintPk, operator.publicKey);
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
