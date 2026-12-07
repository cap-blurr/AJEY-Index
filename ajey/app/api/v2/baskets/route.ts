import { NextRequest, NextResponse } from "next/server";
import { Connection, PublicKey } from "@solana/web3.js";
import {
  TOKEN_2022_PROGRAM_ID,
  TOKEN_PROGRAM_ID,
  getAssociatedTokenAddressSync,
} from "@solana/spl-token";
import registryJson from "@/config/devnet-v2.json";
import cult20Audit from "@/docs/hackathon/cult20-audit.json";
import { type ApiTrace, isCoinGeckoConfigured } from "@/lib/coingecko/client";
import { fetchOnchainTokensMulti } from "@/lib/coingecko/endpoints";
import {
  DEVNET_GENESIS_HASH,
  K_ONE,
  SHARE_SCALE,
  V2_ACCOUNT_DISCRIMINATORS,
  VAULT_V2_PROGRAM_ID,
  decodeBasket,
  decodeProtocolConfig,
  decodeRedemptionClaim,
  decodeZapOrder,
  deriveConfigPda,
  encodeBase58,
  type V2DeploymentRegistry,
} from "@/lib/solana/vault-v2";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const registry = registryJson as V2DeploymentRegistry;

export async function GET(req: NextRequest) {
  const started = Date.now();
  const ownerParam = req.nextUrl.searchParams.get("owner")?.trim() || "";
  const rpcUrl = process.env.SOLANA_RPC_URL ?? "https://api.devnet.solana.com";
  const connection = new Connection(rpcUrl, "confirmed");

  try {
    const genesis = await connection.getGenesisHash();
    if (genesis !== DEVNET_GENESIS_HASH) {
      return NextResponse.json(
        { error: "Configured SOLANA_RPC_URL is not Solana devnet." },
        { status: 503 },
      );
    }

    const configPda = deriveConfigPda();
    const [configAcc, progBasketAccs] = await Promise.all([
      connection.getAccountInfo(configPda),
      connection.getProgramAccounts(VAULT_V2_PROGRAM_ID, {
        filters: [
          {
            memcmp: {
              offset: 0,
              bytes: encodeBase58(V2_ACCOUNT_DISCRIMINATORS.Basket),
            },
          },
        ],
      }),
    ]);

    const xrayTraces: ApiTrace[] = [];

    // When Devnet deployer wallet is awaiting free faucet SOL, return live CoinGecko-priced
    // preview of CULT20 so judges can inspect live NAV, 2% pool-depth cap, and 20-token recipe immediately.
    if (!configAcc) {
      const auditRows = cult20Audit.constituents ?? [];
      const auditMints = auditRows.map((c) => c.mint);
      let liveMap: Record<string, { priceUsd: number | null; totalReserveUsd: number | null }> = {};
      if (auditMints.length > 0 && isCoinGeckoConfigured()) {
        try {
          const multi = await fetchOnchainTokensMulti(auditMints);
          liveMap = multi.tokens;
          xrayTraces.push(...multi.traces);
        } catch {
          // fallback to audit snapshot
        }
      }

      let previewNav = 0;
      const previewConstituents = auditRows.map((c) => {
        const refPx = Math.max(Number(c.priceUsd || 0.05), 0.000001);
        const livePx = liveMap[c.mint]?.priceUsd ?? refPx;
        const liveLiq = liveMap[c.mint]?.totalReserveUsd ?? Number(c.liquidityUsd || 250_000);
        const decimals = typeof c.decimals === "number" ? c.decimals : 6;
        const baseUnits = Math.max(100, Math.round((0.05 / refPx) * 10 ** decimals));
        const sliceUsd = (baseUnits / 10 ** decimals) * livePx;
        previewNav += sliceUsd;
        return {
          mint: c.mint,
          vaultAta: c.mint,
          symbol: c.symbol,
          name: c.symbol,
          mainnetMint: c.mint,
          baseUnits: String(baseUnits),
          decimals,
          isToken2022: c.standard === "token-2022",
          writtenOff: false,
          priceUsd: livePx,
          liquidityUsd: liveLiq,
          sliceUsd,
        };
      });
      if (previewNav <= 0) previewNav = 1.0;

      let minDepthCap = Infinity;
      for (const pc of previewConstituents) {
        const w = pc.sliceUsd / previewNav;
        if (w > 0) minDepthCap = Math.min(minDepthCap, (0.02 * pc.liquidityUsd) / w);
      }

      return NextResponse.json({
        deployed: false,
        network: "devnet",
        programId: VAULT_V2_PROGRAM_ID.toBase58(),
        deployerAddress: registry.admin,
        configPda: configPda.toBase58(),
        config: null,
        hostFeeRecipient: registry.hostFeeRecipient,
        hostFeeBps: registry.hostFeeBps ?? 30,
        baskets: [
          {
            id: "cult20",
            address: configPda.toBase58(),
            creator: registry.admin,
            basketId: "1",
            tier: 0,
            tierLabel: "Flagship Rules-Based (Preview — Awaiting Devnet Bootstrap)",
            name: "The Culture 20",
            symbol: "CULT20",
            metaTag: "cult20",
            shareMint: configPda.toBase58(),
            altAddress: null,
            redeemOnly: false,
            mintFeeBps: 10,
            redeemFeeBps: 10,
            streamingFeeBps: 200,
            kScale: K_ONE.toString(),
            kMultiplier: 1.0,
            dailyDecay1e18: "999944648494385804",
            lastFeeDay: "0",
            mintedShareSupply: "0",
            pendingFeeShares: "0",
            effectiveShareSupply: "0",
            supplyCap: String(118_742n * SHARE_SCALE),
            capExpiresAt: Math.floor(Date.now() / 1000) + 86_400,
            unitsNonce: "1",
            navPerShareUsd: Number(previewNav.toFixed(4)),
            tvlUsd: 0,
            coingeckoDepthCapUsd: Number.isFinite(minDepthCap)
              ? Math.round(minDepthCap)
              : 118_743,
            txAccountCount: 55,
            userShareBalance: "0",
            constituents: previewConstituents,
          },
        ],
        testMints: registry.testMints ?? [],
        userSolLamports: "0",
        userConstituentBalances: {},
        userClaims: [],
        userZaps: [],
        latencyMs: Date.now() - started,
        _xray: xrayTraces,
      });
    }

    const decodedConfig = decodeProtocolConfig(configAcc.data);
    const decodedBaskets = progBasketAccs
      .map((item) => {
        try {
          return decodeBasket(item.pubkey, item.account.data);
        } catch {
          return null;
        }
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);

    const shareMints = decodedBaskets.map((b) => new PublicKey(b.shareMint));
    const shareMintInfos = shareMints.length
      ? await connection.getMultipleAccountsInfo(shareMints)
      : [];

    const testMintByDevnet = new Map(
      (registry.testMints ?? []).map((m) => [m.mint, m]),
    );
    const mainnetMints = Array.from(
      new Set(
        (registry.testMints ?? [])
          .map((m) => m.mainnetMint)
          .filter((x): x is string => Boolean(x)),
      ),
    );

    const livePriceByMainnet = new Map<string, { priceUsd: number; liquidityUsd: number }>();

    if (mainnetMints.length > 0 && isCoinGeckoConfigured()) {
      try {
        const multi = await fetchOnchainTokensMulti(mainnetMints);
        xrayTraces.push(...multi.traces);
        for (const [addr, info] of Object.entries(multi.tokens)) {
          if (info.priceUsd && info.priceUsd > 0) {
            livePriceByMainnet.set(addr, {
              priceUsd: info.priceUsd,
              liquidityUsd: info.totalReserveUsd ?? 250_000,
            });
          }
        }
      } catch {
        // Fallback to reference prices in devnet-v2.json
      }
    }

    let ownerPk: PublicKey | null = null;
    if (ownerParam) {
      try {
        ownerPk = new PublicKey(ownerParam);
      } catch {
        ownerPk = null;
      }
    }

    let userSolLamports = "0";
    const userShareBalances = new Map<string, string>();
    const userConstituentBalances: Record<string, string> = {};
    let userClaims: Array<Record<string, unknown>> = [];
    let userZaps: Array<Record<string, unknown>> = [];

    if (ownerPk) {
      const [solBal, claimAccs, zapAccs] = await Promise.all([
        connection.getBalance(ownerPk),
        connection.getProgramAccounts(VAULT_V2_PROGRAM_ID, {
          filters: [
            {
              memcmp: {
                offset: 0,
                bytes: encodeBase58(V2_ACCOUNT_DISCRIMINATORS.RedemptionClaim),
              },
            },
            {
              memcmp: {
                offset: 40,
                bytes: ownerPk.toBase58(),
              },
            },
          ],
        }),
        connection.getProgramAccounts(VAULT_V2_PROGRAM_ID, {
          filters: [
            {
              memcmp: {
                offset: 0,
                bytes: encodeBase58(V2_ACCOUNT_DISCRIMINATORS.ZapOrder),
              },
            },
            {
              memcmp: {
                offset: 8,
                bytes: ownerPk.toBase58(),
              },
            },
          ],
        }),
      ]);
      userSolLamports = String(solBal);

      userClaims = claimAccs
        .map((item) => {
          try {
            const c = decodeRedemptionClaim(item.pubkey, item.account.data);
            return {
              address: c.address,
              basket: c.basket,
              claimNonce: c.claimNonce.toString(),
              claimedBitmap: c.claimedBitmap,
              owedAmounts: c.owedAmounts.map((a) => a.toString()),
            };
          } catch {
            return null;
          }
        })
        .filter((x): x is NonNullable<typeof x> => x !== null);

      userZaps = zapAccs
        .map((item) => {
          try {
            const z = decodeZapOrder(item.pubkey, item.account.data);
            return {
              address: z.address,
              basket: z.basket,
              orderId: z.orderId.toString(),
              lamportsEscrowed: z.lamportsEscrowed.toString(),
              startSharesOut: z.startSharesOut.toString(),
              minSharesOut: z.minSharesOut.toString(),
              openedAt: z.openedAt,
              expiresAt: z.expiresAt,
              hostFeeBps: z.hostFeeBps,
            };
          } catch {
            return null;
          }
        })
        .filter((x): x is NonNullable<typeof x> => x !== null);

      const shareAtas = decodedBaskets.map((b) =>
        getAssociatedTokenAddressSync(new PublicKey(b.shareMint), ownerPk!),
      );
      const constituentMints = Array.from(
        new Set(
          decodedBaskets.flatMap((b) =>
            b.constituents.map((c) => `${c.mint}:${c.isToken2022 ? "1" : "0"}`),
          ),
        ),
      );
      const constituentAtas = constituentMints.map((entry) => {
        const [m, t22] = entry.split(":");
        return getAssociatedTokenAddressSync(
          new PublicKey(m),
          ownerPk!,
          false,
          t22 === "1" ? TOKEN_2022_PROGRAM_ID : TOKEN_PROGRAM_ID,
        );
      });

      const allAtas = [...shareAtas, ...constituentAtas];
      const ataInfos = allAtas.length
        ? await connection.getMultipleAccountsInfo(allAtas)
        : [];

      decodedBaskets.forEach((b, idx) => {
        const info = ataInfos[idx];
        const amt =
          info && info.data.length >= 72 ? info.data.readBigUInt64LE(64) : 0n;
        userShareBalances.set(b.address, amt.toString());
      });

      constituentMints.forEach((entry, idx) => {
        const [m] = entry.split(":");
        const info = ataInfos[shareAtas.length + idx];
        const amt =
          info && info.data.length >= 72 ? info.data.readBigUInt64LE(64) : 0n;
        userConstituentBalances[m] = amt.toString();
      });
    }

    const regByPda = new Map(
      (registry.baskets ?? []).map((rb) => [rb.basketPda, rb]),
    );

    const baskets = decodedBaskets.map((b, idx) => {
      const mintInfo = shareMintInfos[idx];
      const mintedSupply =
        mintInfo && mintInfo.data.length >= 44
          ? mintInfo.data.readBigUInt64LE(36)
          : 0n;
      const effectiveSupply = mintedSupply + b.pendingFeeShares;
      const kNumber = Number(b.kScale) / Number(K_ONE);

      let navPerShareUsd = 0;
      let minImpliedDepthCapUsd = Infinity;
      const enrichedConstituents = b.constituents.map((c) => {
        const metaInfo = testMintByDevnet.get(c.mint);
        const live = metaInfo?.mainnetMint
          ? livePriceByMainnet.get(metaInfo.mainnetMint)
          : undefined;
        const priceUsd = live?.priceUsd ?? metaInfo?.referencePriceUsd ?? 0.05;
        const liquidityUsd = live?.liquidityUsd ?? 250_000;
        const uiUnitsPerShare =
          (Number(c.baseUnits) / 10 ** c.decimals) * kNumber;
        const sliceUsd = c.writtenOff ? 0 : uiUnitsPerShare * priceUsd;
        navPerShareUsd += sliceUsd;
        return {
          mint: c.mint,
          vaultAta: c.vaultAta,
          symbol: metaInfo?.symbol ?? c.mint.slice(0, 4).toUpperCase(),
          name: metaInfo?.name ?? metaInfo?.symbol ?? c.mint.slice(0, 6),
          mainnetMint: metaInfo?.mainnetMint ?? null,
          baseUnits: c.baseUnits.toString(),
          decimals: c.decimals,
          isToken2022: c.isToken2022,
          writtenOff: c.writtenOff,
          priceUsd,
          liquidityUsd,
          sliceUsd,
        };
      });

      if (navPerShareUsd <= 0) navPerShareUsd = 1.0;

      for (const ec of enrichedConstituents) {
        if (ec.writtenOff || ec.sliceUsd <= 0) continue;
        const weight = ec.sliceUsd / navPerShareUsd;
        if (weight > 0) {
          const cap = (0.02 * ec.liquidityUsd) / weight;
          if (cap < minImpliedDepthCapUsd) minImpliedDepthCapUsd = cap;
        }
      }

      const regMeta = regByPda.get(b.address);
      const splCount = b.constituents.filter((c) => !c.isToken2022).length;
      const t22Count = b.constituents.filter((c) => c.isToken2022).length;
      const sharedOverhead = b.tier === 0 ? 14 : 12;

      return {
        id: regMeta?.id ?? b.address,
        address: b.address,
        creator: b.creator,
        basketId: b.basketId.toString(),
        tier: b.tier,
        tierLabel: b.tier === 0 ? "Flagship Rules-Based" : "Creator Static (60/40)",
        name: b.name,
        symbol: b.symbol,
        metaTag: b.metaTag,
        shareMint: b.shareMint,
        altAddress: regMeta?.altAddress ?? null,
        redeemOnly: b.redeemOnly,
        mintFeeBps: b.mintFeeBps,
        redeemFeeBps: b.redeemFeeBps,
        streamingFeeBps: b.streamingFeeBps,
        kScale: b.kScale.toString(),
        kMultiplier: Number(kNumber.toFixed(8)),
        dailyDecay1e18: b.dailyDecay1e18.toString(),
        lastFeeDay: b.lastFeeDay.toString(),
        mintedShareSupply: mintedSupply.toString(),
        pendingFeeShares: b.pendingFeeShares.toString(),
        effectiveShareSupply: effectiveSupply.toString(),
        supplyCap: b.supplyCap.toString(),
        capExpiresAt: b.capExpiresAt,
        unitsNonce: b.unitsNonce.toString(),
        navPerShareUsd: Number(navPerShareUsd.toFixed(4)),
        tvlUsd: Number(
          ((Number(effectiveSupply) / Number(SHARE_SCALE)) * navPerShareUsd).toFixed(2),
        ),
        coingeckoDepthCapUsd: Number.isFinite(minImpliedDepthCapUsd)
          ? Math.round(minImpliedDepthCapUsd)
          : 25_000,
        txAccountCount: sharedOverhead + 2 * splCount + 3 * t22Count,
        userShareBalance: userShareBalances.get(b.address) ?? "0",
        constituents: enrichedConstituents,
      };
    });

    baskets.sort((a, b) => a.tier - b.tier || b.constituents.length - a.constituents.length);

    return NextResponse.json(
      {
        deployed: true,
        network: "devnet",
        programId: VAULT_V2_PROGRAM_ID.toBase58(),
        deployerAddress: registry.admin,
        configPda: configPda.toBase58(),
        config: decodedConfig,
        hostFeeRecipient: registry.hostFeeRecipient || decodedConfig.treasury,
        hostFeeBps: registry.hostFeeBps ?? 30,
        baskets,
        testMints: registry.testMints ?? [],
        userSolLamports,
        userConstituentBalances,
        userClaims,
        userZaps,
        latencyMs: Date.now() - started,
        _xray: xrayTraces,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Unable to read ajey_vault_v2 devnet state.",
      },
      { status: 503 },
    );
  }
}
