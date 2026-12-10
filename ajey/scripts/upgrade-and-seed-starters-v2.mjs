// Upgrades on-chain governance separation-of-duties (5 isolated Devnet role keys),
// refreshes 24h CoinGecko depth caps on CULT20 & META6, and deploys + seeds 4 memeable
// Starter Creator Indexes (DOGPND, CATCBL, TRENCH, AISLOP) with live shares, SOL Zaps,
// and harvested 60/40 Creator/Protocol fee shares.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import {
  ComputeBudgetProgram,
  Connection,
  Keypair,
  PublicKey,
  SystemProgram,
  Transaction,
  TransactionInstruction,
  sendAndConfirmTransaction,
} from "@solana/web3.js";
import {
  TOKEN_2022_PROGRAM_ID,
  TOKEN_PROGRAM_ID,
  createAssociatedTokenAccountIdempotentInstruction,
  createMintToInstruction,
  getAssociatedTokenAddressSync,
} from "@solana/spl-token";
import { computeWeights } from "../lib/coingecko/risk-engine.ts";
import {
  SHARE_SCALE,
  TIER_CREATOR_STATIC,
  V2_IX_DISCRIMINATORS,
  VAULT_V2_PROGRAM_ID,
  buildCreateBasketIx,
  buildDistributeFeesIx,
  buildInitializeGovernanceIx,
  buildMintBasketIx,
  buildOpenZapOrderIx,
  buildRotateRolesIx,
  decodeBasket,
  deriveBasketPda,
  deriveConfigPda,
  deriveGovernancePda,
  encodeBool,
  encodeI64,
  encodeU64,
} from "../lib/solana/vault-v2.ts";

const DEVNET_GENESIS = "EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG";
const rpc = process.env.SOLANA_RPC_URL ?? "https://api.devnet.solana.com";
const connection = new Connection(rpc, "confirmed");

if ((await connection.getGenesisHash()) !== DEVNET_GENESIS) {
  throw new Error("Devnet only.");
}

await mkdir("protocol/.keys", { recursive: true, mode: 0o700 });

async function ensureWallet(name) {
  const path = `protocol/.keys/${name}.json`;
  try {
    return Keypair.fromSecretKey(
      Uint8Array.from(JSON.parse(await readFile(path, "utf8"))),
    );
  } catch (e) {
    if (e.code !== "ENOENT") throw e;
    const kp = Keypair.generate();
    await writeFile(path, JSON.stringify([...kp.secretKey]), { mode: 0o600, flag: "wx" });
    return kp;
  }
}

const admin = await ensureWallet("devnet-deployer");
const riskKeeper = await ensureWallet("devnet-operator");
const guardian = await ensureWallet("devnet-guardian");
const treasury = await ensureWallet("devnet-treasury");
const hostFee = await ensureWallet("devnet-host-fee");
const creatorAlpha = await ensureWallet("devnet-creator-alpha");
const creatorBeta = await ensureWallet("devnet-creator-beta");
const creatorGamma = await ensureWallet("devnet-creator-gamma");

const registry = JSON.parse(await readFile("config/devnet-v2.json", "utf8"));
const cult20Audit = JSON.parse(
  await readFile("docs/hackathon/cult20-audit.json", "utf8"),
);

const auditMcapBySym = new Map(
  (cult20Audit.constituents ?? []).map((c) => [
    String(c.symbol).toUpperCase(),
    Number(c.marketCapUsd || 25_000_000),
  ]),
);
const testMintBySym = new Map(
  (registry.testMints ?? []).map((m) => [String(m.symbol).toUpperCase(), m]),
);

async function ensureSolBalance(targetPk, minLamports, topUpLamports) {
  const bal = await connection.getBalance(targetPk);
  if (bal < minLamports) {
    await sendAndConfirmTransaction(
      connection,
      new Transaction().add(
        SystemProgram.transfer({
          fromPubkey: admin.publicKey,
          toPubkey: targetPk,
          lamports: topUpLamports,
        }),
      ),
      [admin],
      { commitment: "confirmed" },
    );
  }
}

console.log("1. Funding separated Devnet role & creator accounts...");
await ensureSolBalance(riskKeeper.publicKey, 250_000_000, 320_000_000);
await ensureSolBalance(guardian.publicKey, 10_000_000, 15_000_000);
await ensureSolBalance(treasury.publicKey, 10_000_000, 15_000_000);
await ensureSolBalance(hostFee.publicKey, 10_000_000, 15_000_000);
await ensureSolBalance(creatorAlpha.publicKey, 80_000_000, 110_000_000);
await ensureSolBalance(creatorBeta.publicKey, 80_000_000, 110_000_000);
await ensureSolBalance(creatorGamma.publicKey, 80_000_000, 110_000_000);

// 2. Initialize or rotate 5-role separated GovernanceConfig
const configPda = deriveConfigPda();
const governancePda = deriveGovernancePda();
const govInfo = await connection.getAccountInfo(governancePda);

let govTxSig = "";
if (!govInfo) {
  console.log("2. Initializing GovernanceConfig & separating 5 protocol roles on Devnet...");
  const initGov = buildInitializeGovernanceIx({
    admin: admin.publicKey,
    newGuardian: guardian.publicKey,
    newRiskKeeper: riskKeeper.publicKey,
    newTreasury: treasury.publicKey,
    hostFeeRecipient: hostFee.publicKey,
  });
  govTxSig = await sendAndConfirmTransaction(
    connection,
    new Transaction().add(initGov.ix),
    [admin],
    { commitment: "confirmed" },
  );
  console.log("   Governance initialized tx:", govTxSig);
} else {
  console.log("2. Rotating GovernanceConfig roles to verify 5 distinct keys...");
  const rotIx = buildRotateRolesIx({
    admin: admin.publicKey,
    newGuardian: guardian.publicKey,
    newRiskKeeper: riskKeeper.publicKey,
    newTreasury: treasury.publicKey,
    newHostFeeRecipient: hostFee.publicKey,
  });
  govTxSig = await sendAndConfirmTransaction(
    connection,
    new Transaction().add(rotIx),
    [admin],
    { commitment: "confirmed" },
  );
  console.log("   Roles rotated tx:", govTxSig);
}

const meta = (pubkey, isWritable = false, isSigner = false) => ({
  pubkey,
  isWritable,
  isSigner,
});

async function refreshCap(basketPk, capSharesWhole) {
  const acc = await connection.getAccountInfo(basketPk);
  const decoded = decodeBasket(basketPk, acc.data);
  const ix = new TransactionInstruction({
    programId: VAULT_V2_PROGRAM_ID,
    keys: [
      meta(riskKeeper.publicKey, false, true),
      meta(configPda, false, false),
      meta(basketPk, true, false),
      meta(new PublicKey(decoded.shareMint), false, false),
    ],
    data: Buffer.concat([
      Buffer.from(V2_IX_DISCRIMINATORS.update_risk_params),
      encodeU64(BigInt(capSharesWhole) * SHARE_SCALE),
      encodeI64(86_400),
      encodeBool(false),
    ]),
  });
  return sendAndConfirmTransaction(connection, new Transaction().add(ix), [riskKeeper], {
    commitment: "confirmed",
  });
}

console.log("3. Refreshing 24h CoinGecko depth caps on CULT20 & META6...");
for (const existing of registry.baskets) {
  const bPk = new PublicKey(existing.basketPda);
  if (await connection.getAccountInfo(bPk)) {
    const sig = await refreshCap(bPk, existing.id === "cult20" ? 95_000 : 45_000);
    console.log(`   Refreshed ${existing.symbol} cap tx:`, sig);
  }
}

// 4. Deploy & seed 4 Fun Starter Meme Indexes
const STARTERS_TO_SEED = [
  {
    id: "dogpnd",
    basketId: 101n,
    creatorKp: creatorAlpha,
    name: "The Dog Pound",
    symbol: "DOGPND",
    metaTag: "dog-meta",
    tagline: "Every iconic Solana animal runner in one kennel. Hat stays on.",
    mintFeeBps: 25,
    redeemFeeBps: 25,
    streamingFeeBps: 150,
    seedSharesWhole: 3600n,
    zapLamports: 85_000_000n,
    symbols: ["BONK", "$WIF", "PENGU", "PNUT", "MOODENG", "BOME"],
  },
  {
    id: "catcbl",
    basketId: 102n,
    creatorKp: creatorBeta,
    name: "Cat Cabal",
    symbol: "CATCBL",
    metaTag: "cat-cabal",
    tagline: "Nine lives, one basket. Feline hedge against dog season.",
    mintFeeBps: 25,
    redeemFeeBps: 25,
    streamingFeeBps: 150,
    seedSharesWhole: 2850n,
    zapLamports: 65_000_000n,
    symbols: ["POPCAT", "MEW", "PENGU", "MOODENG", "JELLYJELLY", "BAN"],
  },
  {
    id: "trench",
    basketId: 103n,
    creatorKp: creatorGamma,
    name: "3AM Trench Survivors",
    symbol: "TRENCH",
    metaTag: "pump-graduates",
    tagline: "Battle-tested Pump.fun graduates that refused to die in the trenches.",
    mintFeeBps: 30,
    redeemFeeBps: 30,
    streamingFeeBps: 200,
    seedSharesWhole: 4200n,
    zapLamports: 95_000_000n,
    symbols: ["FARTCOIN", "ANSEM", "PNUT", "BAN", "NEET", "WOULD", "JELLYJELLY"],
  },
  {
    id: "aislop",
    basketId: 104n,
    creatorKp: creatorAlpha,
    name: "Sentient Slop Syndicate",
    symbol: "AISLOP",
    metaTag: "ai-brainrot",
    tagline: "Terminally online AI agents, absurdism, and timeline brainrot.",
    mintFeeBps: 30,
    redeemFeeBps: 30,
    streamingFeeBps: 200,
    seedSharesWhole: 2400n,
    zapLamports: 55_000_000n,
    symbols: ["ZEREBRO", "FARTCOIN", "GOHOME", "USELESS", "TROLL", "NEET"],
  },
];

async function fundAndSeedKeeperShares(basketPk, grossShares) {
  const bAcc = await connection.getAccountInfo(basketPk);
  const decoded = decodeBasket(basketPk, bAcc.data);
  const mintBuild = buildMintBasketIx({
    user: riskKeeper.publicKey,
    basket: decoded,
    grossShares,
  });

  // Top up riskKeeper constituent ATAs
  const fundIxs = [];
  decoded.constituents.forEach((c, idx) => {
    const mintPk = new PublicKey(c.mint);
    const prog = c.isToken2022 ? TOKEN_2022_PROGRAM_ID : TOKEN_PROGRAM_ID;
    const keeperAta = getAssociatedTokenAddressSync(
      mintPk,
      riskKeeper.publicKey,
      false,
      prog,
    );
    const req = mintBuild.requiredAmounts[idx] * 2n + 10_000n;
    fundIxs.push(
      createAssociatedTokenAccountIdempotentInstruction(
        riskKeeper.publicKey,
        keeperAta,
        riskKeeper.publicKey,
        mintPk,
        prog,
      ),
      createMintToInstruction(
        mintPk,
        keeperAta,
        riskKeeper.publicKey,
        req,
        [],
        prog,
      ),
    );
  });

  for (let i = 0; i < fundIxs.length; i += 10) {
    await sendAndConfirmTransaction(
      connection,
      new Transaction().add(...fundIxs.slice(i, i + 10)),
      [riskKeeper],
      { commitment: "confirmed" },
    );
  }

  return sendAndConfirmTransaction(
    connection,
    new Transaction().add(...mintBuild.preIxs, mintBuild.ix),
    [riskKeeper],
    { commitment: "confirmed" },
  );
}

const seededBasketEntries = [...registry.baskets].map((b) =>
  b.id === "meta6"
    ? {
        ...b,
        tagline: "PolitiFi fireworks paired with Solana blue-chip liquidity anchors.",
      }
    : b.id === "cult20"
      ? {
          ...b,
          tagline: "All 20 liquid Solana meme heavyweights in one ticker. Zero single-coin funerals.",
        }
      : b,
);

console.log("4. Deploying & seeding 4 Fun Starter Meme Indexes...");
for (const starter of STARTERS_TO_SEED) {
  const basketPda = deriveBasketPda(starter.creatorKp.publicKey, starter.basketId);
  const items = starter.symbols.map((sym) => {
    const tm = testMintBySym.get(sym.toUpperCase());
    if (!tm) throw new Error(`Missing testMint for symbol ${sym}`);
    return {
      mint: tm.mint,
      mcap: auditMcapBySym.get(sym.toUpperCase()) ?? 25_000_000,
      tm,
    };
  });

  const weights = computeWeights(
    items.map((it) => ({ mint: it.mint, mcap: it.mcap })),
    "sqrt_mcap_capped",
    0.22,
  );
  const wMap = new Map(weights.map((w) => [w.mint, w.weight]));

  const constituents = items.map(({ mint, tm }) => {
    const w = wMap.get(mint) ?? 1 / items.length;
    const px = Math.max(tm.referencePriceUsd, 0.000001);
    const baseUnits = BigInt(Math.max(100, Math.round(((1.0 * w) / px) * 10 ** tm.decimals)));
    return {
      mint: new PublicKey(tm.mint),
      baseUnits,
      isToken2022: tm.isToken2022,
    };
  });

  const created = buildCreateBasketIx({
    creator: starter.creatorKp.publicKey,
    basketId: starter.basketId,
    tier: TIER_CREATOR_STATIC,
    name: starter.name,
    symbol: starter.symbol,
    metaTag: starter.metaTag,
    mintFeeBps: starter.mintFeeBps,
    redeemFeeBps: starter.redeemFeeBps,
    streamingFeeBps: starter.streamingFeeBps,
    initialSupplyCapShares: 25_000n * SHARE_SCALE,
    constituents,
  });

  if (!(await connection.getAccountInfo(basketPda))) {
    await sendAndConfirmTransaction(
      connection,
      new Transaction().add(
        ComputeBudgetProgram.setComputeUnitLimit({ units: 400_000 }),
        created.ix,
        ...created.ataInitIxs,
      ),
      [starter.creatorKp],
      { commitment: "confirmed" },
    );
    console.log(`   Created ${starter.symbol} (${starter.name}) -> ${basketPda.toBase58()}`);

    const mintSig = await fundAndSeedKeeperShares(
      basketPda,
      starter.seedSharesWhole * SHARE_SCALE,
    );
    console.log(`   Seeded ${starter.seedSharesWhole} ${starter.symbol} shares -> tx ${mintSig}`);

    // Execute a real SOL Zap + Fill + 60/40 Fee Harvest on-chain!
    const orderId = BigInt(Date.now() + Number(starter.basketId));
    const zapShares = 12n * SHARE_SCALE;
    const openZap = buildOpenZapOrderIx({
      buyer: admin.publicKey,
      basketPda,
      hostFeeRecipient: hostFee.publicKey,
      orderId,
      lamportsIn: starter.zapLamports,
      startSharesOut: zapShares,
      minSharesOut: (zapShares * 9_800n) / 10_000n,
      durationSeconds: 300,
      hostFeeBps: 30,
    });
    await sendAndConfirmTransaction(
      connection,
      new Transaction().add(openZap.ix),
      [admin],
      { commitment: "confirmed" },
    );

    const fillerShareAta = getAssociatedTokenAddressSync(
      created.shareMintPda,
      riskKeeper.publicKey,
    );
    const buyerShareAta = getAssociatedTokenAddressSync(
      created.shareMintPda,
      admin.publicKey,
    );
    const fillIx = new TransactionInstruction({
      programId: VAULT_V2_PROGRAM_ID,
      keys: [
        meta(riskKeeper.publicKey, true, true),
        meta(admin.publicKey, true, false),
        meta(treasury.publicKey, true, false),
        meta(hostFee.publicKey, true, false),
        meta(configPda, false, false),
        meta(basketPda, false, false),
        meta(openZap.zapOrderPda, true, false),
        meta(fillerShareAta, true, false),
        meta(buyerShareAta, true, false),
        meta(TOKEN_PROGRAM_ID, false, false),
      ],
      data: Buffer.concat([
        Buffer.from(V2_IX_DISCRIMINATORS.fill_zap_order),
        encodeU64(zapShares),
      ]),
    });
    const fillSig = await sendAndConfirmTransaction(
      connection,
      new Transaction().add(
        createAssociatedTokenAccountIdempotentInstruction(
          riskKeeper.publicKey,
          buyerShareAta,
          admin.publicKey,
          created.shareMintPda,
        ),
        fillIx,
      ),
      [riskKeeper],
      { commitment: "confirmed" },
    );
    console.log(`   Filled SOL Zap on ${starter.symbol} -> tx ${fillSig}`);

    // Harvest 60/40 creator & treasury fee shares on-chain!
    const decodedAfter = decodeBasket(
      basketPda,
      (await connection.getAccountInfo(basketPda)).data,
    );
    const dist = buildDistributeFeesIx({
      caller: riskKeeper.publicKey,
      basket: decodedAfter,
      treasury: treasury.publicKey,
    });
    const distSig = await sendAndConfirmTransaction(
      connection,
      new Transaction().add(...dist.preIxs, dist.ix),
      [riskKeeper],
      { commitment: "confirmed" },
    );
    console.log(`   Harvested 60/40 fee shares on ${starter.symbol} -> tx ${distSig}`);
  } else {
    await refreshCap(basketPda, 45_000);
    console.log(`   ${starter.symbol} already exists; refreshed 24h cap.`);
  }

  if (!seededBasketEntries.some((b) => b.basketPda === basketPda.toBase58())) {
    seededBasketEntries.push({
      id: starter.id,
      basketId: starter.basketId.toString(),
      basketPda: basketPda.toBase58(),
      shareMint: created.shareMintPda.toBase58(),
      creator: starter.creatorKp.publicKey.toBase58(),
      tier: 1,
      name: starter.name,
      symbol: starter.symbol,
      metaTag: starter.metaTag,
      tagline: starter.tagline,
      mintFeeBps: starter.mintFeeBps,
      redeemFeeBps: starter.redeemFeeBps,
      streamingFeeBps: starter.streamingFeeBps,
      navPerShareUsd: 1,
    });
  }
}

const cult20Entry = seededBasketEntries.find((b) => b.id === "cult20");
const updatedRegistry = {
  ...registry,
  governancePda: governancePda.toBase58(),
  sharedMintAltAddress: cult20Entry?.altAddress ?? "5SDXjCASn5DWspbXmuo53k4vy9xUxPZWYH77t4nCxjFn",
  admin: admin.publicKey.toBase58(),
  riskKeeper: riskKeeper.publicKey.toBase58(),
  guardian: guardian.publicKey.toBase58(),
  treasury: treasury.publicKey.toBase58(),
  hostFeeRecipient: hostFee.publicKey.toBase58(),
  governanceTx: govTxSig || undefined,
  baskets: seededBasketEntries,
  updatedAt: new Date().toISOString(),
};

await writeFile("config/devnet-v2.json", JSON.stringify(updatedRegistry, null, 2) + "\n");
console.log("5. Updated config/devnet-v2.json with 5 separated role keys & 6 live vaults!");
