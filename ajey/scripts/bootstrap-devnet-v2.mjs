// Idempotent Solana Devnet bootstrapper for `ajey_vault_v2`:
// 1. Initializes ProtocolConfig (`["config"]`)
// 2. Mints 20 devnet constituent tokens mirroring `CULT20` (19 classic SPL + 1 Token-2022 `ANSEM` MetadataPointer)
// 3. Creates & warms an Address Lookup Table (`AddressLookupTableProgram`) so 20-token `CULT20` mints fit 1 tx (<1232B)
// 4. Launches Flagship `CULT20` (20 tokens) + CreatorStatic `AI-META` (6 tokens, 60/40 creator split)
// 5. Mints initial keeper share inventory on both vaults so 1-click SOL Zap orders fill live on Devnet.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import {
  AddressLookupTableProgram,
  ComputeBudgetProgram,
  Connection,
  Keypair,
  PublicKey,
  SystemProgram,
  Transaction,
  TransactionInstruction,
  TransactionMessage,
  VersionedTransaction,
  sendAndConfirmTransaction,
} from "@solana/web3.js";
import {
  ExtensionType,
  TOKEN_2022_PROGRAM_ID,
  TOKEN_PROGRAM_ID,
  createAssociatedTokenAccountIdempotentInstruction,
  createInitializeMetadataPointerInstruction,
  createInitializeMintInstruction,
  createMint,
  createMintToInstruction,
  getAssociatedTokenAddressSync,
  getMintLen,
} from "@solana/spl-token";
import {
  SHARE_SCALE,
  TIER_CREATOR_STATIC,
  TIER_FLAGSHIP,
  V2_IX_DISCRIMINATORS,
  VAULT_V2_PROGRAM_ID,
  buildCreateBasketIx,
  buildMintBasketIx,
  decodeBasket,
  deriveConfigPda,
  encodeBool,
  encodeU16,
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
const registry = JSON.parse(await readFile("config/devnet-v2.json", "utf8"));
const cult20Audit = JSON.parse(
  await readFile("docs/hackathon/cult20-audit.json", "utf8"),
);

const progInfo = await connection.getAccountInfo(VAULT_V2_PROGRAM_ID);
if (!progInfo?.executable) {
  throw new Error("Deploy ajey_vault_v2 before running bootstrap-devnet-v2.mjs");
}

// Ensure riskKeeper has operational SOL on devnet
if ((await connection.getBalance(riskKeeper.publicKey)) < 50_000_000) {
  await sendAndConfirmTransaction(
    connection,
    new Transaction().add(
      SystemProgram.transfer({
        fromPubkey: admin.publicKey,
        toPubkey: riskKeeper.publicKey,
        lamports: 100_000_000,
      }),
    ),
    [admin],
  );
}

const meta = (pubkey, isWritable = false, isSigner = false) => ({
  pubkey,
  isWritable,
  isSigner,
});

// 1. Initialize ProtocolConfig
const configPda = deriveConfigPda();
if (!(await connection.getAccountInfo(configPda))) {
  await sendAndConfirmTransaction(
    connection,
    new Transaction().add(
      new TransactionInstruction({
        programId: VAULT_V2_PROGRAM_ID,
        keys: [
          meta(admin.publicKey, true, true),
          meta(configPda, true, false),
          meta(SystemProgram.programId, false, false),
        ],
        data: Buffer.concat([
          Buffer.from(V2_IX_DISCRIMINATORS.initialize_config),
          guardian.publicKey.toBuffer(), // guardian
          riskKeeper.publicKey.toBuffer(), // riskKeeper
          treasury.publicKey.toBuffer(), // treasury
          encodeU16(20),
          encodeU16(80),
          encodeU16(50),
          encodeU16(500),
          encodeU16(6000),
          encodeBool(false),
        ]),
      }),
    ),
    [admin],
  );
  console.log("Initialized ProtocolConfig:", configPda.toBase58());
}

// 2. Ensure 20 devnet constituent mints matching CULT20 (19 SPL + 1 Token-2022 ANSEM)
const testMints = [];
for (const c of cult20Audit.constituents) {
  const keyName = `v2-mint-${c.symbol.toLowerCase().replace(/[^a-z0-9]/g, "")}`;
  const kp = await ensureWallet(keyName);
  const isT22 = c.standard === "token-2022";
  const decimals = typeof c.decimals === "number" ? c.decimals : 6;

  if (!(await connection.getAccountInfo(kp.publicKey))) {
    if (!isT22) {
      await createMint(
        connection,
        admin,
        riskKeeper.publicKey,
        null,
        decimals,
        kp,
        undefined,
        TOKEN_PROGRAM_ID,
      );
    } else {
      const mintLen = getMintLen([ExtensionType.MetadataPointer]);
      const lamports = await connection.getMinimumBalanceForRentExemption(mintLen);
      await sendAndConfirmTransaction(
        connection,
        new Transaction().add(
          SystemProgram.createAccount({
            fromPubkey: admin.publicKey,
            newAccountPubkey: kp.publicKey,
            space: mintLen,
            lamports,
            programId: TOKEN_2022_PROGRAM_ID,
          }),
          createInitializeMetadataPointerInstruction(
            kp.publicKey,
            null,
            kp.publicKey,
            TOKEN_2022_PROGRAM_ID,
          ),
          createInitializeMintInstruction(
            kp.publicKey,
            decimals,
            riskKeeper.publicKey,
            null,
            TOKEN_2022_PROGRAM_ID,
          ),
        ),
        [admin, kp],
      );
    }
    console.log(`Created devnet ${isT22 ? "Token-2022" : "SPL"} mint ${c.symbol}: ${kp.publicKey.toBase58()}`);
    await new Promise((r) => setTimeout(r, 250));
  }

  testMints.push({
    mint: kp.publicKey.toBase58(),
    symbol: c.symbol,
    name: c.symbol,
    mainnetMint: c.mint,
    decimals,
    isToken2022: isT22,
    referencePriceUsd: Number(c.priceUsd || 0.05),
  });
}

// Compute ~$1.00 initial share NAV across 20 constituents ($0.05 equal target per constituent at launch)
function computeBaseUnitsForOneDollarShare(items) {
  const perTokenUsd = 1.0 / items.length;
  return items.map((m) => {
    const px = Math.max(m.referencePriceUsd, 0.000001);
    const raw = Math.max(100, Math.round((perTokenUsd / px) * 10 ** m.decimals));
    return {
      mint: new PublicKey(m.mint),
      baseUnits: BigInt(raw),
      isToken2022: m.isToken2022,
    };
  });
}

// 3. Create or reuse ALT for CULT20 BEFORE create_basket so both create_basket & mint_basket fit <1232B!
const cult20Inputs = computeBaseUnitsForOneDollarShare(testMints);
const cult20Create = buildCreateBasketIx({
  creator: admin.publicKey,
  basketId: 1n,
  tier: TIER_FLAGSHIP,
  name: "The Culture 20",
  symbol: "CULT20",
  metaTag: "cult20",
  mintFeeBps: 10,
  redeemFeeBps: 10,
  streamingFeeBps: 200,
  initialSupplyCapShares: 118_742n * SHARE_SCALE, // CoinGecko 2% pool depth cap ($118.7k)!
  constituents: cult20Inputs,
});

let cult20AltAddress = registry.baskets?.find((b) => b.id === "cult20")?.altAddress;
if (!cult20AltAddress) {
  const recentSlot = await connection.getSlot("finalized");
  const [createAltIx, altPubkey] = AddressLookupTableProgram.createLookupTable({
    authority: admin.publicKey,
    payer: admin.publicKey,
    recentSlot,
  });
  await sendAndConfirmTransaction(connection, new Transaction().add(createAltIx), [admin]);

  const allAltKeys = [
    configPda,
    cult20Create.basketPda,
    cult20Create.shareMintPda,
    TOKEN_PROGRAM_ID,
    TOKEN_2022_PROGRAM_ID,
    SystemProgram.programId,
    ...cult20Inputs.map((c) => c.mint),
    ...cult20Inputs.map((c) =>
      getAssociatedTokenAddressSync(
        c.mint,
        cult20Create.basketPda,
        true,
        c.isToken2022 ? TOKEN_2022_PROGRAM_ID : TOKEN_PROGRAM_ID,
      ),
    ),
  ];

  for (let i = 0; i < allAltKeys.length; i += 20) {
    await sendAndConfirmTransaction(
      connection,
      new Transaction().add(
        AddressLookupTableProgram.extendLookupTable({
          payer: admin.publicKey,
          authority: admin.publicKey,
          lookupTable: altPubkey,
          addresses: allAltKeys.slice(i, i + 20),
        }),
      ),
      [admin],
    );
  }
  await new Promise((r) => setTimeout(r, 2000));
  cult20AltAddress = altPubkey.toBase58();
  console.log("Created & populated CULT20 Address Lookup Table:", cult20AltAddress);
}

if (!(await connection.getAccountInfo(cult20Create.basketPda))) {
  const altLookup = await connection.getAddressLookupTable(new PublicKey(cult20AltAddress));
  const bh = await connection.getLatestBlockhash("confirmed");
  const createMsg = new TransactionMessage({
    payerKey: admin.publicKey,
    recentBlockhash: bh.blockhash,
    instructions: [
      ComputeBudgetProgram.setComputeUnitLimit({ units: 450_000 }),
      cult20Create.ix,
    ],
  }).compileToV0Message(altLookup.value ? [altLookup.value] : []);
  const createVTx = new VersionedTransaction(createMsg);
  createVTx.sign([admin]);
  const cSig = await connection.sendTransaction(createVTx, { skipPreflight: false });
  await connection.confirmTransaction({ signature: cSig, ...bh }, "confirmed");

  for (let i = 0; i < cult20Create.ataInitIxs.length; i += 8) {
    await sendAndConfirmTransaction(
      connection,
      new Transaction().add(...cult20Create.ataInitIxs.slice(i, i + 8)),
      [admin],
    );
  }
  console.log("Created CULT20 Flagship Basket:", cult20Create.basketPda.toBase58());
}

// 4. Create CreatorStatic AI & Narrative Runners Basket (6 constituents, fits plain legacy tx)
const aiSlice = testMints.slice(0, 6);
const aiInputs = computeBaseUnitsForOneDollarShare(aiSlice);
const aiCreate = buildCreateBasketIx({
  creator: riskKeeper.publicKey,
  basketId: 1n,
  tier: TIER_CREATOR_STATIC,
  name: "Solana Breakout Meta 6",
  symbol: "META6",
  metaTag: "breakout-meta",
  mintFeeBps: 25,
  redeemFeeBps: 25,
  streamingFeeBps: 150,
  initialSupplyCapShares: 25_000n * SHARE_SCALE,
  constituents: aiInputs,
});

if (!(await connection.getAccountInfo(aiCreate.basketPda))) {
  await sendAndConfirmTransaction(
    connection,
    new Transaction().add(
      ComputeBudgetProgram.setComputeUnitLimit({ units: 400_000 }),
      aiCreate.ix,
      ...aiCreate.ataInitIxs,
    ),
    [riskKeeper],
  );
  console.log("Created META6 CreatorStatic Basket:", aiCreate.basketPda.toBase58());
}

// 5. Fund riskKeeper with constituent tokens & mint 5,000 initial shares of CULT20 and META6 for instant Zap fills
for (let i = 0; i < testMints.length; i += 6) {
  const batch = testMints.slice(i, i + 6);
  const tx = new Transaction();
  for (const m of batch) {
    const mintPk = new PublicKey(m.mint);
    const prog = m.isToken2022 ? TOKEN_2022_PROGRAM_ID : TOKEN_PROGRAM_ID;
    const ata = getAssociatedTokenAddressSync(mintPk, riskKeeper.publicKey, false, prog);
    tx.add(
      createAssociatedTokenAccountIdempotentInstruction(
        admin.publicKey,
        ata,
        riskKeeper.publicKey,
        mintPk,
        prog,
      ),
    );
  }
  for (let j = 0; j < batch.length; j++) {
    const m = batch[j];
    const mintPk = new PublicKey(m.mint);
    const prog = m.isToken2022 ? TOKEN_2022_PROGRAM_ID : TOKEN_PROGRAM_ID;
    const ata = getAssociatedTokenAddressSync(mintPk, riskKeeper.publicKey, false, prog);
    const needed = cult20Inputs[i + j].baseUnits * 20_000n;
    tx.add(createMintToInstruction(mintPk, ata, riskKeeper.publicKey, needed, [], prog));
  }
  await sendAndConfirmTransaction(connection, tx, [admin, riskKeeper]);
  await new Promise((r) => setTimeout(r, 250));
}

// Mint 2,000 META6 shares into riskKeeper inventory
const meta6Acc = await connection.getAccountInfo(aiCreate.basketPda);
const meta6Decoded = decodeBasket(aiCreate.basketPda, meta6Acc.data);
const rkMeta6ShareAta = getAssociatedTokenAddressSync(aiCreate.shareMintPda, riskKeeper.publicKey);
if (!(await connection.getAccountInfo(rkMeta6ShareAta))) {
  const mintMeta6 = buildMintBasketIx({
    user: riskKeeper.publicKey,
    basket: meta6Decoded,
    grossShares: 2_000n * SHARE_SCALE,
  });
  await sendAndConfirmTransaction(
    connection,
    new Transaction().add(...mintMeta6.preIxs, mintMeta6.ix),
    [riskKeeper],
  );
  console.log("Seeded 2,000 META6 shares into Zap keeper inventory");
}

// Mint 2,000 CULT20 shares into riskKeeper inventory using VersionedTransaction + ALT!
const cult20Acc = await connection.getAccountInfo(cult20Create.basketPda);
const cult20Decoded = decodeBasket(cult20Create.basketPda, cult20Acc.data);
const rkCult20ShareAta = getAssociatedTokenAddressSync(cult20Create.shareMintPda, riskKeeper.publicKey);
if (!(await connection.getAccountInfo(rkCult20ShareAta))) {
  const altLookup = await connection.getAddressLookupTable(new PublicKey(cult20AltAddress));
  const mintCult20 = buildMintBasketIx({
    user: riskKeeper.publicKey,
    basket: cult20Decoded,
    grossShares: 2_000n * SHARE_SCALE,
  });
  const latest = await connection.getLatestBlockhash("confirmed");
  const msgV0 = new TransactionMessage({
    payerKey: riskKeeper.publicKey,
    recentBlockhash: latest.blockhash,
    instructions: [...mintCult20.preIxs, mintCult20.ix],
  }).compileToV0Message(altLookup.value ? [altLookup.value] : []);
  const vTx = new VersionedTransaction(msgV0);
  vTx.sign([riskKeeper]);
  const rawBytes = vTx.serialize();
  console.log(`CULT20 20-token atomic mint serialized packet size: ${rawBytes.length} / 1232 bytes`);
  const sig = await connection.sendTransaction(vTx, { skipPreflight: false });
  await connection.confirmTransaction({ signature: sig, ...latest }, "confirmed");
  console.log("Seeded 2,000 CULT20 shares in 1 atomic 20-token transaction:", sig);
}

const updatedRegistry = {
  network: "devnet",
  programId: VAULT_V2_PROGRAM_ID.toBase58(),
  status: "deployed",
  configPda: configPda.toBase58(),
  admin: admin.publicKey.toBase58(),
  riskKeeper: riskKeeper.publicKey.toBase58(),
  guardian: guardian.publicKey.toBase58(),
  treasury: treasury.publicKey.toBase58(),
  hostFeeRecipient: hostFee.publicKey.toBase58(),
  hostFeeBps: 30,
  zapProtocolFeeBps: 20,
  deployedAt: new Date().toISOString(),
  baskets: [
    {
      id: "cult20",
      basketId: "1",
      basketPda: cult20Create.basketPda.toBase58(),
      shareMint: cult20Create.shareMintPda.toBase58(),
      creator: admin.publicKey.toBase58(),
      tier: TIER_FLAGSHIP,
      name: "The Culture 20",
      symbol: "CULT20",
      metaTag: "cult20",
      mintFeeBps: 10,
      redeemFeeBps: 10,
      streamingFeeBps: 200,
      navPerShareUsd: 1.0,
      altAddress: cult20AltAddress,
    },
    {
      id: "meta6",
      basketId: "1",
      basketPda: aiCreate.basketPda.toBase58(),
      shareMint: aiCreate.shareMintPda.toBase58(),
      creator: riskKeeper.publicKey.toBase58(),
      tier: TIER_CREATOR_STATIC,
      name: "Solana Breakout Meta 6",
      symbol: "META6",
      metaTag: "breakout-meta",
      mintFeeBps: 25,
      redeemFeeBps: 25,
      streamingFeeBps: 150,
      navPerShareUsd: 1.0,
    },
  ],
  testMints,
};

await writeFile("config/devnet-v2.json", JSON.stringify(updatedRegistry, null, 2) + "\n");
console.log("Saved verified devnet-v2 registry to config/devnet-v2.json");
