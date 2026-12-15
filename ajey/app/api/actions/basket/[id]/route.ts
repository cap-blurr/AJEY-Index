import { NextRequest, NextResponse } from "next/server";
import { Connection, PublicKey } from "@solana/web3.js";
import registryJson from "@/config/devnet-v2.json";
import { CoinGeckoUpstreamError, isCoinGeckoConfigured } from "@/lib/coingecko/client";
import { fetchOnchainTokenPrices, fetchSimpleCoinPrices } from "@/lib/coingecko/endpoints";
import {
  DEVNET_GENESIS_HASH,
  K_ONE,
  SHARE_SCALE,
  VAULT_V2_PROGRAM_ID,
  buildOpenZapOrderIx,
  decodeBasket,
  decodeProtocolConfig,
  deriveConfigPda,
  finalizeUnsignedTx,
  type V2DeploymentRegistry,
} from "@/lib/solana/vault-v2";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const registry = registryJson as V2DeploymentRegistry;

const ACTION_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET,POST,PUT,OPTIONS",
  "Access-Control-Allow-Headers":
    "Content-Type, Authorization, Content-Encoding, Accept-Encoding, X-Action-Version, X-Blockchain-Ids",
  "Access-Control-Expose-Headers": "X-Action-Version, X-Blockchain-Ids",
  "X-Action-Version": "2.2.1",
  "X-Blockchain-Ids": "solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG",
  "Cache-Control": "no-store",
};

function resolveBasketAddress(idParam: string): {
  basketPda: string | null;
  fallbackName: string;
  fallbackSymbol: string;
} {
  const lower = idParam.toLowerCase();
  const byId = (registry.baskets ?? []).find(
    (b) => b.id.toLowerCase() === lower || b.symbol.toLowerCase() === lower,
  );
  if (byId) {
    return {
      basketPda: byId.basketPda,
      fallbackName: byId.name,
      fallbackSymbol: byId.symbol,
    };
  }
  try {
    const pk = new PublicKey(idParam);
    return {
      basketPda: pk.toBase58(),
      fallbackName: "Ajey Custom Meta Basket",
      fallbackSymbol: "AJEY",
    };
  } catch {
    return {
      basketPda: null,
      fallbackName: "The Culture 20",
      fallbackSymbol: "CULT20",
    };
  }
}

async function fetchSolUsdPrice(): Promise<number> {
  if (!isCoinGeckoConfigured()) return 155;
  try {
    const { prices } = await fetchSimpleCoinPrices(["solana"]);
    const px = Number(prices?.solana?.usd ?? 0);
    return Number.isFinite(px) && px > 1 ? px : 155;
  } catch (err) {
    if (err instanceof CoinGeckoUpstreamError) {
      return 155;
    }
    return 155;
  }
}

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: ACTION_HEADERS });
}

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const origin = req.nextUrl.origin;
  const resolved = resolveBasketAddress(id);

  let liveSymbol = resolved.fallbackSymbol;
  let title = `${resolved.fallbackName} (${resolved.fallbackSymbol}) — AjeyMarkets`;
  let description =
    "Risk-capped Solana memecoin index vault powered by CoinGecko Analyst depth & authority gates. Zap SOL into an escrowed decaying-quote order on Solana Devnet (0.20% protocol + 0.30% host fee; unconditional in-kind exit).";
  let disabled = false;

  if (resolved.basketPda) {
    try {
      const connection = new Connection(
        process.env.SOLANA_RPC_URL ?? "https://api.devnet.solana.com",
        "confirmed",
      );
      const [acc, cfgAcc] = await Promise.all([
        connection.getAccountInfo(new PublicKey(resolved.basketPda)),
        connection.getAccountInfo(deriveConfigPda()),
      ]);
      const cfgPaused = cfgAcc ? decodeProtocolConfig(cfgAcc.data).mintPaused : false;
      if (acc && acc.owner.equals(VAULT_V2_PROGRAM_ID)) {
        const b = decodeBasket(resolved.basketPda, acc.data);
        liveSymbol = b.symbol;
        const kMult = (Number(b.kScale) / Number(K_ONE)).toFixed(6);
        const tierLabel = b.tier === 0 ? "Flagship Index" : "Creator Static Vault (60/40 Split)";
        title = `Zap into ${b.name} (${b.symbol}) · ${b.constituents.length} Coins`;
        description = `${tierLabel} on Solana Devnet · ${b.constituents.length} verified constituents · Recipe multiplier k=${kMult} · Streaming ${(b.streamingFeeBps / 100).toFixed(2)}%/yr · Market & pool depth data provided by CoinGecko.`;
        const ataInfos = await connection.getMultipleAccountsInfo(
          b.constituents.map((c) => new PublicKey(c.vaultAta)),
        );
        const vaultReady = ataInfos.every(Boolean);
        const capExpired = Math.floor(Date.now() / 1000) > b.capExpiresAt;
        disabled = b.redeemOnly || cfgPaused || !vaultReady || capExpired;
      } else {
        disabled = true;
      }
    } catch {
      disabled = true;
    }
  } else {
    disabled = true;
  }

  const baseHref = `/api/actions/basket/${encodeURIComponent(id)}`;
  const iconUrl = `${origin}/api/og/vault/${encodeURIComponent(id)}`;
  return NextResponse.json(
    {
      type: "action",
      icon: iconUrl,
      title,
      description,
      label: `Zap SOL into ${liveSymbol}`,
      disabled,
      links: {
        actions: [
          {
            type: "transaction",
            label: "Zap 0.1 SOL",
            href: `${baseHref}?amount=0.1`,
          },
          {
            type: "transaction",
            label: "Zap 0.5 SOL",
            href: `${baseHref}?amount=0.5`,
          },
          {
            type: "transaction",
            label: "Zap 1 SOL",
            href: `${baseHref}?amount=1`,
          },
          {
            type: "transaction",
            label: "Zap Custom SOL",
            href: `${baseHref}?amount={amount}`,
            parameters: [
              {
                name: "amount",
                label: "Enter SOL amount (Devnet)",
                required: true,
                type: "number",
                min: 0.02,
                max: 25,
              },
            ],
          },
        ],
      },
    },
    { headers: ACTION_HEADERS },
  );
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const resolved = resolveBasketAddress(id);
    if (!resolved.basketPda) {
      return NextResponse.json(
        { message: "Basket is not deployed on Solana devnet yet." },
        { status: 404, headers: ACTION_HEADERS },
      );
    }

    const body = (await req.json()) as { account?: unknown };
    if (!body || typeof body.account !== "string") {
      return NextResponse.json(
        { message: "Missing Blink signer account in request body." },
        { status: 400, headers: ACTION_HEADERS },
      );
    }

    const buyer = new PublicKey(body.account);
    const amountRaw = Number(req.nextUrl.searchParams.get("amount") ?? "0.25");
    if (!Number.isFinite(amountRaw) || amountRaw < 0.01 || amountRaw > 50) {
      return NextResponse.json(
        { message: "Choose a SOL amount between 0.01 and 50 SOL." },
        { status: 400, headers: ACTION_HEADERS },
      );
    }

    const connection = new Connection(
      process.env.SOLANA_RPC_URL ?? "https://api.devnet.solana.com",
      "confirmed",
    );
    if ((await connection.getGenesisHash()) !== DEVNET_GENESIS_HASH) {
      return NextResponse.json(
        { message: "RPC endpoint is not Solana devnet." },
        { status: 503, headers: ACTION_HEADERS },
      );
    }

    const basketPk = new PublicKey(resolved.basketPda);
    const [basketAcc, cfgAcc] = await Promise.all([
      connection.getAccountInfo(basketPk),
      connection.getAccountInfo(deriveConfigPda()),
    ]);
    if (!basketAcc || !basketAcc.owner.equals(VAULT_V2_PROGRAM_ID)) {
      return NextResponse.json(
        { message: "Basket PDA not found on Solana devnet." },
        { status: 404, headers: ACTION_HEADERS },
      );
    }
    if (cfgAcc && decodeProtocolConfig(cfgAcc.data).mintPaused) {
      return NextResponse.json(
        { message: "New mints and SOL Zaps are temporarily paused by the Emergency Guardian." },
        { status: 409, headers: ACTION_HEADERS },
      );
    }
    const basket = decodeBasket(basketPk, basketAcc.data);
    if (basket.redeemOnly) {
      return NextResponse.json(
        { message: "This vault is currently in redeem-only mode." },
        { status: 409, headers: ACTION_HEADERS },
      );
    }
    if (Math.floor(Date.now() / 1000) > basket.capExpiresAt) {
      return NextResponse.json(
        { message: "Vault 24h depth cap needs a refresh heartbeat before new Zaps." },
        { status: 409, headers: ACTION_HEADERS },
      );
    }
    const solUsd = await fetchSolUsdPrice();

    // Compute live per-share NAV from constituent base_units * k and live CoinGecko prices
    const testMintByDevnet = new Map((registry.testMints ?? []).map((m) => [m.mint, m]));
    const mainnetMints = Array.from(
      new Set(
        basket.constituents
          .map((c) => testMintByDevnet.get(c.mint)?.mainnetMint)
          .filter((x): x is string => Boolean(x)),
      ),
    );
    const livePrices: Record<string, { priceUsd?: number }> = {};
    if (mainnetMints.length > 0 && isCoinGeckoConfigured()) {
      try {
        const res = await fetchOnchainTokenPrices(mainnetMints);
        Object.assign(livePrices, res.prices);
      } catch {
        // fall back to reference prices
      }
    }
    const kNum = Number(basket.kScale) / Number(K_ONE);
    let navPerShareUsd = 0;
    for (const c of basket.constituents) {
      if (c.writtenOff) continue;
      const metaInfo = testMintByDevnet.get(c.mint);
      const livePx = metaInfo?.mainnetMint ? livePrices[metaInfo.mainnetMint]?.priceUsd : undefined;
      const px = livePx && livePx > 0 ? livePx : (metaInfo?.referencePriceUsd ?? 0.05);
      navPerShareUsd += (Number(c.baseUnits) / 10 ** c.decimals) * kNum * px;
    }
    const safeNav = Math.max(navPerShareUsd, 0.01);

    const lamportsIn = BigInt(Math.round(amountRaw * 1_000_000_000));
    const netUsd = amountRaw * solUsd * 0.995; // after 0.20% proto + 0.30% host fee
    if (netUsd < safeNav) {
      const minSol = Math.ceil((safeNav / (solUsd * 0.995)) * 1000) / 1000;
      return NextResponse.json(
        { message: `Minimum SOL Zap for 1.0 ${basket.symbol} share is ${minSol.toFixed(3)} SOL.` },
        { status: 400, headers: ACTION_HEADERS },
      );
    }
    const startShares = BigInt(Math.round((netUsd / safeNav) * Number(SHARE_SCALE)));
    const minShares = (startShares * 9_800n) / 10_000n; // 2% decaying floor over 5 minutes
    const orderId = BigInt(Date.now());
    const hostRecipient = new PublicKey(
      registry.hostFeeRecipient || basket.creator,
    );

    const { ix } = buildOpenZapOrderIx({
      buyer,
      basketPda: basketPk,
      hostFeeRecipient: hostRecipient,
      orderId,
      lamportsIn,
      startSharesOut: startShares,
      minSharesOut: minShares,
      durationSeconds: 300,
      hostFeeBps: registry.hostFeeBps ?? 30,
    });

    const built = await finalizeUnsignedTx(connection, buyer, [ix]);
    const serialized = built.transaction
      .serialize({ requireAllSignatures: false, verifySignatures: false })
      .toString("base64");

    return NextResponse.json(
      {
        type: "transaction",
        transaction: serialized,
        message: `Escrowing ${amountRaw} Devnet SOL into ${basket.symbol} ZapOrder (#${orderId.toString()}). Unfilled orders refund 100% after 5m.`,
      },
      { headers: ACTION_HEADERS },
    );
  } catch (err) {
    return NextResponse.json(
      {
        message:
          err instanceof Error
            ? err.message
            : "Unable to build Solana Action transaction.",
      },
      { status: 500, headers: ACTION_HEADERS },
    );
  }
}
