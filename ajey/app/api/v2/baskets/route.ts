import { NextRequest, NextResponse } from "next/server";
import {
  Connection,
  PublicKey,
  Transaction,
  TransactionInstruction,
} from "@solana/web3.js";
import {
  TOKEN_2022_PROGRAM_ID,
  TOKEN_PROGRAM_ID,
  getAssociatedTokenAddressSync,
} from "@solana/spl-token";
import registryJson from "@/config/devnet-v2.json";
import cult20Audit from "@/docs/hackathon/cult20-audit.json";
import { loadOperatorKeypair } from "@/lib/server/devnet-operator";
import {
  CoinGeckoUpstreamError,
  isCoinGeckoConfigured,
  type ApiTrace,
} from "@/lib/coingecko/client";
import {
  fetchOnchainTokenPrices,
  fetchOnchainTokensMulti,
  fetchSimpleCoinPrices,
} from "@/lib/coingecko/endpoints";
import { getStarterMetaBySymbol, resolveBasketRouteId } from "@/lib/starter-indexes";
import {
  getMultipleAccountsInfoChunked,
  sendAndConfirmServerTxHttp,
} from "@/lib/solana/tx-executor";
import {
  DEVNET_GENESIS_HASH,
  K_ONE,
  SHARE_SCALE,
  V2_ACCOUNT_DISCRIMINATORS,
  V2_IX_DISCRIMINATORS,
  VAULT_V2_PROGRAM_ID,
  decodeBasket,
  decodeGovernanceConfig,
  decodeProtocolConfig,
  decodeRedemptionClaim,
  decodeZapOrder,
  deriveConfigPda,
  deriveGovernancePda,
  encodeBase58,
  encodeBool,
  encodeI64,
  encodeU64,
  type V2DeploymentRegistry,
} from "@/lib/solana/vault-v2";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const registry = registryJson as V2DeploymentRegistry;

async function fetchLiveSolPriceUsd(): Promise<{ priceUsd: number; trace: ApiTrace | null }> {
  if (!isCoinGeckoConfigured()) return { priceUsd: 155, trace: null };
  try {
    const { prices, trace } = await fetchSimpleCoinPrices(["solana"]);
    const px = Number(prices?.solana?.usd ?? 0);
    return {
      priceUsd: Number.isFinite(px) && px > 1 ? px : 155,
      trace,
    };
  } catch (err) {
    if (err instanceof CoinGeckoUpstreamError) {
      return { priceUsd: 155, trace: null };
    }
    return { priceUsd: 155, trace: null };
  }
}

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
    const governancePda = deriveGovernancePda();

    const [configAcc, govAcc, progBasketAccs, solQuote] = await Promise.all([
      connection.getAccountInfo(configPda),
      connection.getAccountInfo(governancePda),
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
      fetchLiveSolPriceUsd(),
    ]);

    const solPriceUsd = solQuote.priceUsd;
    const xrayTraces: ApiTrace[] = solQuote.trace ? [solQuote.trace] : [];

    if (!configAcc) {
      const auditRows = cult20Audit.constituents ?? [];
      return NextResponse.json({
        deployed: false,
        network: "devnet",
        programId: VAULT_V2_PROGRAM_ID.toBase58(),
        solPriceUsd,
        sharedMintAltAddress: registry.sharedMintAltAddress ?? null,
        deployerAddress: registry.admin,
        configPda: configPda.toBase58(),
        governancePda: governancePda.toBase58(),
        config: null,
        governance: null,
        feeAccounts: null,
        hostFeeRecipient: registry.hostFeeRecipient,
        hostFeeBps: registry.hostFeeBps ?? 30,
        baskets: [],
        auditFallbackCount: auditRows.length,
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
    const decodedGov = govAcc ? decodeGovernanceConfig(govAcc.data) : null;
    const resolvedHostRecipient =
      decodedGov?.hostFeeRecipient ?? registry.hostFeeRecipient ?? decodedConfig.treasury;

    let decodedBaskets = progBasketAccs
      .map((item) => {
        try {
          return decodeBasket(item.pubkey, item.account.data);
        } catch {
          return null;
        }
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);

    // Self-heal expiring/expired 24h CoinGecko supply caps automatically when operator signer is configured
    const nowSec = Math.floor(Date.now() / 1000);
    const staleBaskets = decodedBaskets.filter((b) => b.capExpiresAt - nowSec < 14_400);
    if (staleBaskets.length > 0) {
      const operator = await loadOperatorKeypair();
      if (operator && operator.publicKey.toBase58() === decodedConfig.riskKeeper) {
        try {
          const tx = new Transaction();
          for (const sb of staleBaskets.slice(0, 6)) {
            const capShares = sb.supplyCap >= 1_000n * SHARE_SCALE ? sb.supplyCap : 45_000n * SHARE_SCALE;
            tx.add(
              new TransactionInstruction({
                programId: VAULT_V2_PROGRAM_ID,
                keys: [
                  { pubkey: operator.publicKey, isWritable: false, isSigner: true },
                  { pubkey: configPda, isWritable: false, isSigner: false },
                  { pubkey: new PublicKey(sb.address), isWritable: true, isSigner: false },
                  { pubkey: new PublicKey(sb.shareMint), isWritable: false, isSigner: false },
                ],
                data: Buffer.concat([
                  Buffer.from(V2_IX_DISCRIMINATORS.update_risk_params),
                  encodeU64(capShares),
                  encodeI64(86_400),
                  encodeBool(sb.redeemOnly),
                ]),
              }),
            );
          }
          await sendAndConfirmServerTxHttp(connection, tx, [operator]);
          // Reload refreshed basket accounts
          const refreshedInfos = await getMultipleAccountsInfoChunked(
            connection,
            decodedBaskets.map((b) => new PublicKey(b.address)),
            100,
          );
          decodedBaskets = decodedBaskets.map((b, idx) =>
            refreshedInfos[idx]
              ? decodeBasket(b.address, refreshedInfos[idx]!.data)
              : b,
          );
        } catch {
          // non-fatal if devnet RPC throttles
        }
      }
    }

    const shareMints = decodedBaskets.map((b) => new PublicKey(b.shareMint));
    const treasuryPk = new PublicKey(decodedConfig.treasury);
    const hostFeePk = new PublicKey(resolvedHostRecipient);
    const keeperPk = new PublicKey(decodedConfig.riskKeeper);

    // Query share mint supplies + treasury fee ATAs + every vault's constituent ATAs (chunked <=100 per RPC call!)
    const treasuryFeeAtas = decodedBaskets.map((b) =>
      getAssociatedTokenAddressSync(new PublicKey(b.shareMint), treasuryPk),
    );
    const allVaultAtaKeys: PublicKey[] = [];
    const vaultAtaOffsets: Array<{ start: number; count: number }> = [];
    for (const b of decodedBaskets) {
      const start = allVaultAtaKeys.length;
      for (const c of b.constituents) {
        allVaultAtaKeys.push(new PublicKey(c.vaultAta));
      }
      vaultAtaOffsets.push({ start, count: b.constituents.length });
    }

    const [batchAccs, vaultAtaInfos, treasurySolBal, hostSolBal, keeperSolBal] = await Promise.all([
      shareMints.length
        ? getMultipleAccountsInfoChunked(connection, [...shareMints, ...treasuryFeeAtas], 100)
        : Promise.resolve([]),
      allVaultAtaKeys.length
        ? getMultipleAccountsInfoChunked(connection, allVaultAtaKeys, 100)
        : Promise.resolve([]),
      connection.getBalance(treasuryPk),
      connection.getBalance(hostFeePk),
      connection.getBalance(keeperPk),
    ]);

    const bCount = decodedBaskets.length;
    const shareMintInfos = batchAccs.slice(0, bCount);
    const treasuryAtaInfos = batchAccs.slice(bCount, bCount * 2);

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

    const liveTokenMap = new Map<
      string,
      {
        priceUsd: number;
        liquidityUsd: number;
        marketCapUsd: number | null;
        volume24hUsd: number;
        priceChange24hPct: number;
        imageUrl: string | null;
      }
    >();

    if (mainnetMints.length > 0 && isCoinGeckoConfigured()) {
      const [multiRes, simpleRes] = await Promise.allSettled([
        fetchOnchainTokensMulti(mainnetMints),
        fetchOnchainTokenPrices(mainnetMints),
      ]);

      const multiTokens =
        multiRes.status === "fulfilled" ? multiRes.value.tokens : {};
      const simplePrices =
        simpleRes.status === "fulfilled" ? simpleRes.value.prices : {};

      if (multiRes.status === "fulfilled") xrayTraces.push(...multiRes.value.traces);
      if (simpleRes.status === "fulfilled") xrayTraces.push(...simpleRes.value.traces);

      for (const addr of mainnetMints) {
        const m = multiTokens[addr];
        const s = simplePrices[addr];
        const px = m?.priceUsd ?? s?.priceUsd ?? null;
        if (px && px > 0) {
          liveTokenMap.set(addr, {
            priceUsd: px,
            liquidityUsd: m?.totalReserveUsd ?? 250_000,
            marketCapUsd: m?.marketCapUsd ?? m?.fdvUsd ?? s?.marketCapUsd ?? null,
            volume24hUsd: m?.volume24hUsd ?? s?.volume24hUsd ?? 0,
            priceChange24hPct: s?.priceChange24hPct ?? 0,
            imageUrl: m?.imageUrl ?? null,
          });
        }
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
        ? await getMultipleAccountsInfoChunked(connection, allAtas, 100)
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

    let totalHarvestedCreatorUsd = 0;
    let totalHarvestedTreasuryUsd = 0;
    let totalPendingFeesUsd = 0;

    const baskets = decodedBaskets.map((b, idx) => {
      const mintInfo = shareMintInfos[idx];
      const mintedSupply =
        mintInfo && mintInfo.data.length >= 44
          ? mintInfo.data.readBigUInt64LE(36)
          : 0n;

      const tAtaInfo = treasuryAtaInfos[idx];
      const harvestedTreasuryShares =
        tAtaInfo && tAtaInfo.data.length >= 72
          ? tAtaInfo.data.readBigUInt64LE(64)
          : 0n;

      // Derive harvestedCreatorShares directly from the passive Cold Treasury's 40% share ATA
      // so a creator buying/holding shares of their own index in their wallet never inflates
      // earned fee metrics or the on-chain volume odometer!
      const protoShareBps = BigInt(Math.max(1, 10_000 - decodedConfig.creatorFeeShareBps));
      const harvestedCreatorShares =
        b.tier === 1
          ? (harvestedTreasuryShares * BigInt(decodedConfig.creatorFeeShareBps)) / protoShareBps
          : 0n;

      const vaSlice = vaultAtaOffsets[idx];
      let initializedVaultAtas = 0;
      for (let j = 0; j < vaSlice.count; j++) {
        if (vaultAtaInfos[vaSlice.start + j]) initializedVaultAtas++;
      }
      const vaultReady = initializedVaultAtas === b.constituents.length;

      const effectiveSupply = mintedSupply + b.pendingFeeShares;
      const kNumber = Number(b.kScale) / Number(K_ONE);

      let navPerShareUsd = 0;
      let nav24hAgoUsd = 0;
      let weightedDexVolume24hUsd = 0;
      let minImpliedDepthCapUsd = Infinity;

      const enrichedConstituents = b.constituents.map((c) => {
        const metaInfo = testMintByDevnet.get(c.mint);
        const live = metaInfo?.mainnetMint
          ? liveTokenMap.get(metaInfo.mainnetMint)
          : undefined;
        const priceUsd = live?.priceUsd ?? metaInfo?.referencePriceUsd ?? 0.05;
        const liquidityUsd = live?.liquidityUsd ?? 250_000;
        const priceChange24hPct = live?.priceChange24hPct ?? 0;
        const volume24hUsd = live?.volume24hUsd ?? 0;
        const marketCapUsd = live?.marketCapUsd ?? null;
        const imageUrl = live?.imageUrl ?? null;

        const uiUnitsPerShare =
          (Number(c.baseUnits) / 10 ** c.decimals) * kNumber;
        const sliceUsd = c.writtenOff ? 0 : uiUnitsPerShare * priceUsd;
        const factor = Math.max(0.05, 1 + priceChange24hPct / 100);
        const slice24hAgo = c.writtenOff ? 0 : sliceUsd / factor;

        navPerShareUsd += sliceUsd;
        nav24hAgoUsd += slice24hAgo;
        return {
          mint: c.mint,
          vaultAta: c.vaultAta,
          symbol: metaInfo?.symbol ?? c.mint.slice(0, 4).toUpperCase(),
          name: metaInfo?.name ?? metaInfo?.symbol ?? c.mint.slice(0, 6),
          mainnetMint: metaInfo?.mainnetMint ?? null,
          imageUrl,
          baseUnits: c.baseUnits.toString(),
          decimals: c.decimals,
          isToken2022: c.isToken2022,
          writtenOff: c.writtenOff,
          priceUsd,
          priceChange24hPct: Number(priceChange24hPct.toFixed(2)),
          marketCapUsd,
          volume24hUsd,
          liquidityUsd,
          sliceUsd,
        };
      });

      if (navPerShareUsd <= 0) navPerShareUsd = 1.0;
      if (nav24hAgoUsd <= 0) nav24hAgoUsd = navPerShareUsd;

      for (const ec of enrichedConstituents) {
        if (ec.writtenOff || ec.sliceUsd <= 0) continue;
        const weight = ec.sliceUsd / navPerShareUsd;
        weightedDexVolume24hUsd += weight * ec.volume24hUsd;
        if (weight > 0) {
          const cap = (0.02 * ec.liquidityUsd) / weight;
          if (cap < minImpliedDepthCapUsd) minImpliedDepthCapUsd = cap;
        }
      }

      const return24hPct = Number(
        (((navPerShareUsd - nav24hAgoUsd) / nav24hAgoUsd) * 100).toFixed(2),
      );
      const inceptionReturnPct = Number(((navPerShareUsd - 1.0) * 100).toFixed(2));

      const tvlUsd = Number(
        ((Number(effectiveSupply) / Number(SHARE_SCALE)) * navPerShareUsd).toFixed(2),
      );

      // Verifiable on-chain fee-odometer volume: every mint & burn accrues mint_fee_bps / redeem_fee_bps
      // into harvested + pending fee shares.
      const totalFeeSharesNum =
        Number(harvestedCreatorShares + harvestedTreasuryShares + b.pendingFeeShares) /
        Number(SHARE_SCALE);
      const feeRate = Math.max(b.mintFeeBps / 10_000, 0.001);
      const feeImpliedTurnoverUsd = (totalFeeSharesNum / feeRate) * navPerShareUsd;
      const cumulativeVaultVolumeUsd = Number(
        Math.max(tvlUsd, feeImpliedTurnoverUsd).toFixed(2),
      );

      const pendingWhole = Number(b.pendingFeeShares) / Number(SHARE_SCALE);
      const creatorSplitFrac = b.tier === 1 ? decodedConfig.creatorFeeShareBps / 10_000 : 0;
      const harvestedCreatorUsd =
        (Number(harvestedCreatorShares) / Number(SHARE_SCALE)) * navPerShareUsd;
      const harvestedTreasuryUsd =
        (Number(harvestedTreasuryShares) / Number(SHARE_SCALE)) * navPerShareUsd;
      const pendingCreatorUsd = pendingWhole * creatorSplitFrac * navPerShareUsd;
      const pendingTreasuryUsd = pendingWhole * (1 - creatorSplitFrac) * navPerShareUsd;
      const safeSolPx = Math.max(solPriceUsd, 1);
      const pendingCreatorSol = Number((pendingCreatorUsd / safeSolPx).toFixed(6));
      const harvestedCreatorSol = Number((harvestedCreatorUsd / safeSolPx).toFixed(6));
      const creatorTotalEarnedSol = Number(
        ((harvestedCreatorUsd + pendingCreatorUsd) / safeSolPx).toFixed(6),
      );
      const pendingFeesUsd = Number((pendingWhole * navPerShareUsd).toFixed(4));

      totalHarvestedCreatorUsd += harvestedCreatorUsd;
      totalHarvestedTreasuryUsd += harvestedTreasuryUsd;
      totalPendingFeesUsd += pendingWhole * navPerShareUsd;

      const regMeta = regByPda.get(b.address);
      const starterMeta = regMeta
        ? (getStarterMetaBySymbol(regMeta.id) ?? getStarterMetaBySymbol(b.symbol))
        : undefined;
      const splCount = b.constituents.filter((c) => !c.isToken2022).length;
      const t22Count = b.constituents.filter((c) => c.isToken2022).length;
      const sharedOverhead = b.tier === 0 ? 14 : 12;

      return {
        id: resolveBasketRouteId({
          basketAddress: b.address,
          registryId: regMeta?.id,
        }),
        address: b.address,
        creator: b.creator,
        basketId: b.basketId.toString(),
        tier: b.tier,
        tierLabel: b.tier === 0 ? "Flagship Rules-Based" : "Creator Index (60/40 Split)",
        name: b.name,
        symbol: b.symbol,
        metaTag: b.metaTag,
        tagline:
          starterMeta?.tagline ??
          regMeta?.tagline ??
          `Community-curated ${b.constituents.length}-coin Solana meme basket earning 60% creator fee share.`,
        vibeBadge:
          starterMeta?.vibeBadge ?? (b.tier === 0 ? "FLAGSHIP 20" : "COMMUNITY"),
        accent: starterMeta?.accent ?? "#00e5ff",
        shareMint: b.shareMint,
        altAddress:
          regMeta?.altAddress ??
          (b.constituents.length > 8
            ? (registry.keeperAltAddress ??
              registry.sharedMintAltAddress ??
              "5SDXjCASn5DWspbXmuo53k4vy9xUxPZWYH77t4nCxjFn")
            : null),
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
        harvestedCreatorFeeShares: harvestedCreatorShares.toString(),
        harvestedTreasuryFeeShares: harvestedTreasuryShares.toString(),
        effectiveShareSupply: effectiveSupply.toString(),
        supplyCap: b.supplyCap.toString(),
        capExpiresAt: b.capExpiresAt,
        unitsNonce: b.unitsNonce.toString(),
        navPerShareUsd: Number(navPerShareUsd.toFixed(4)),
        return24hPct,
        inceptionReturnPct,
        tvlUsd,
        cumulativeVaultVolumeUsd,
        weightedDexVolume24hUsd: Math.round(weightedDexVolume24hUsd),
        creatorTotalEarnedUsd: Number((harvestedCreatorUsd + pendingCreatorUsd).toFixed(2)),
        creatorTotalEarnedSol,
        pendingCreatorUsd: Number(pendingCreatorUsd.toFixed(4)),
        pendingCreatorSol,
        harvestedCreatorSol,
        pendingFeesUsd,
        protocolTotalEarnedUsd: Number((harvestedTreasuryUsd + pendingTreasuryUsd).toFixed(2)),
        coingeckoDepthCapUsd: Number.isFinite(minImpliedDepthCapUsd)
          ? Math.round(minImpliedDepthCapUsd)
          : 25_000,
        txAccountCount: sharedOverhead + 2 * splCount + 3 * t22Count,
        initializedVaultAtas,
        vaultReady,
        userShareBalance: userShareBalances.get(b.address) ?? "0",
        constituents: enrichedConstituents,
      };
    });

    // Sort Flagship CULT20 first, then highest volume / community vaults
    baskets.sort(
      (a, b) =>
        a.tier - b.tier ||
        b.cumulativeVaultVolumeUsd - a.cumulativeVaultVolumeUsd ||
        b.constituents.length - a.constituents.length,
    );

    const uniqueRoles = new Set([
      decodedConfig.admin,
      decodedConfig.guardian,
      decodedConfig.riskKeeper,
      decodedConfig.treasury,
      resolvedHostRecipient,
    ]);

    return NextResponse.json(
      {
        deployed: true,
        network: "devnet",
        programId: VAULT_V2_PROGRAM_ID.toBase58(),
        solPriceUsd,
        sharedMintAltAddress:
          registry.sharedMintAltAddress ?? "5SDXjCASn5DWspbXmuo53k4vy9xUxPZWYH77t4nCxjFn",
        keeperAltAddress: registry.keeperAltAddress ?? null,
        deployerAddress: registry.admin,
        configPda: configPda.toBase58(),
        governancePda: governancePda.toBase58(),
        config: {
          admin: decodedConfig.admin,
          guardian: decodedConfig.guardian,
          riskKeeper: decodedConfig.riskKeeper,
          treasury: decodedConfig.treasury,
          zapProtocolFeeBps: decodedConfig.zapProtocolFeeBps,
          maxZapHostFeeBps: decodedConfig.maxZapHostFeeBps,
          maxBasketFeeBps: decodedConfig.maxBasketFeeBps,
          maxStreamingFeeBps: decodedConfig.maxStreamingFeeBps,
          creatorFeeShareBps: decodedConfig.creatorFeeShareBps,
          mintPaused: decodedConfig.mintPaused,
          requireRevokedMintAuthority: decodedConfig.requireRevokedMintAuthority,
        },
        governance: decodedGov
          ? {
              pendingAdmin: decodedGov.pendingAdmin,
              hostFeeRecipient: decodedGov.hostFeeRecipient,
              adminTransferProposedAt: decodedGov.adminTransferProposedAt,
              roleRotationsCount: decodedGov.roleRotationsCount.toString(),
              lastRotationAt: decodedGov.lastRotationAt,
              uniqueRoleKeysCount: uniqueRoles.size,
              separationVerified: uniqueRoles.size === 5,
            }
          : null,
        feeAccounts: {
          treasuryAddress: decodedConfig.treasury,
          treasurySolLamports: String(treasurySolBal),
          hostFeeAddress: resolvedHostRecipient,
          hostFeeSolLamports: String(hostSolBal),
          keeperReserveAddress: decodedConfig.riskKeeper,
          keeperReserveSolLamports: String(keeperSolBal),
          totalHarvestedCreatorUsd: Number(totalHarvestedCreatorUsd.toFixed(2)),
          totalHarvestedCreatorSol: Number(
            (totalHarvestedCreatorUsd / Math.max(solPriceUsd, 1)).toFixed(6),
          ),
          totalHarvestedTreasuryUsd: Number(totalHarvestedTreasuryUsd.toFixed(2)),
          totalPendingFeesUsd: Number(totalPendingFeesUsd.toFixed(2)),
          totalPendingCreatorSol: Number(
            baskets.reduce((acc, b) => acc + b.pendingCreatorSol, 0).toFixed(6),
          ),
        },
        hostFeeRecipient: resolvedHostRecipient,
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
            : "Failed to query Solana devnet v2 vaults.",
      },
      { status: 503 },
    );
  }
}
