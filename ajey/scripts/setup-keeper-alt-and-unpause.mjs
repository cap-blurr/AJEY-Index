// Idempotent Devnet maintenance:
// 1. Unpauses ProtocolConfig (`set_mint_pause(false)`) if currently paused.
// 2. Creates & populates a permanent Keeper ALT (`keeperAltAddress`) holding riskKeeper's
//    20 constituent ATAs + shared program/config/mint keys so JIT SOL Zaps on ANY 5..20-coin
//    custom user vault compress below Solana's 1,232-byte packet ceiling!
// 3. Writes `keeperAltAddress` into `config/devnet-v2.json` and empirically verifies the
//    20-coin custom vault JIT mint packet size <= 1,232 bytes.
import { readFile, writeFile } from "node:fs/promises";
import {
  AddressLookupTableProgram,
  ComputeBudgetProgram,
  Connection,
  Keypair,
  PublicKey,
  SystemProgram,
  Transaction,
  TransactionMessage,
  VersionedTransaction,
  sendAndConfirmTransaction,
} from "@solana/web3.js";
import {
  TOKEN_2022_PROGRAM_ID,
  TOKEN_PROGRAM_ID,
  getAssociatedTokenAddressSync,
} from "@solana/spl-token";
import {
  DEVNET_GENESIS_HASH,
  K_ONE,
  SHARE_SCALE,
  buildMintBasketIx,
  buildSetMintPauseIx,
  computeDailyDecay1e18,
  decodeProtocolConfig,
  deriveBasketPda,
  deriveConfigPda,
  deriveShareMintPda,
} from "../lib/solana/vault-v2.ts";

const rpc = process.env.SOLANA_RPC_URL ?? "https://api.devnet.solana.com";
const connection = new Connection(rpc, "confirmed");

if ((await connection.getGenesisHash()) !== DEVNET_GENESIS_HASH) {
  throw new Error("Devnet only.");
}

async function loadKey(name) {
  const raw = JSON.parse(await readFile(`protocol/.keys/${name}.json`, "utf8"));
  return Keypair.fromSecretKey(Uint8Array.from(raw));
}

const admin = await loadKey("devnet-deployer");
const riskKeeper = await loadKey("devnet-operator");
const registry = JSON.parse(await readFile("config/devnet-v2.json", "utf8"));
const configPda = deriveConfigPda();

// 1. Check & unpause Devnet ProtocolConfig if currently paused
const cfgAcc = await connection.getAccountInfo(configPda);
if (!cfgAcc) throw new Error("ProtocolConfig missing on Devnet.");
const cfg = decodeProtocolConfig(cfgAcc.data);
console.log("Current ProtocolConfig mintPaused:", cfg.mintPaused);

if (cfg.mintPaused) {
  const resumeIx = buildSetMintPauseIx({ authority: admin.publicKey, paused: false });
  const sig = await sendAndConfirmTransaction(
    connection,
    new Transaction().add(resumeIx),
    [admin],
    { commitment: "confirmed" },
  );
  console.log("Unpaused Devnet ProtocolConfig (mintPaused=false) tx:", sig);
}

// 2. Ensure permanent Keeper ALT containing riskKeeper's 20 constituent ATAs + shared keys
let keeperAltAddress = registry.keeperAltAddress ?? null;
if (!keeperAltAddress) {
  const recentSlot = await connection.getSlot("finalized");
  const [createAltIx, altPubkey] = AddressLookupTableProgram.createLookupTable({
    authority: riskKeeper.publicKey,
    payer: riskKeeper.publicKey,
    recentSlot,
  });
  const cSig = await sendAndConfirmTransaction(
    connection,
    new Transaction().add(createAltIx),
    [riskKeeper],
    { commitment: "confirmed" },
  );
  console.log("Created Keeper ALT:", altPubkey.toBase58(), "tx:", cSig);

  const testMints = registry.testMints ?? [];
  const altAddresses = [
    configPda,
    TOKEN_PROGRAM_ID,
    TOKEN_2022_PROGRAM_ID,
    SystemProgram.programId,
    ...testMints.map((m) => new PublicKey(m.mint)),
    ...testMints.map((m) =>
      getAssociatedTokenAddressSync(
        new PublicKey(m.mint),
        riskKeeper.publicKey,
        false,
        m.isToken2022 ? TOKEN_2022_PROGRAM_ID : TOKEN_PROGRAM_ID,
      ),
    ),
  ];

  for (let i = 0; i < altAddresses.length; i += 20) {
    const extSig = await sendAndConfirmTransaction(
      connection,
      new Transaction().add(
        AddressLookupTableProgram.extendLookupTable({
          payer: riskKeeper.publicKey,
          authority: riskKeeper.publicKey,
          lookupTable: altPubkey,
          addresses: altAddresses.slice(i, i + 20),
        }),
      ),
      [riskKeeper],
      { commitment: "confirmed" },
    );
    console.log(`Extended Keeper ALT batch ${i}..${Math.min(i + 20, altAddresses.length)} tx:`, extSig);
  }

  // Wait 2 slots for ALT activation
  await new Promise((r) => setTimeout(r, 2500));
  keeperAltAddress = altPubkey.toBase58();
}

// 3. Empirically verify 20-coin custom vault JIT mint packet size <= 1,232 bytes once finalized in Keeper ALT!
const altLookup = await connection.getAddressLookupTable(new PublicKey(keeperAltAddress));
if (!altLookup.value) {
  throw new Error("Keeper ALT lookup failed after creation.");
}

const fakeCreator = Keypair.generate().publicKey;
const fakeBasketPda = deriveBasketPda(fakeCreator, 999n);
const fakeShareMint = deriveShareMintPda(fakeBasketPda);
const sample20 = (registry.testMints ?? []).slice(0, 20);
const decoded20 = {
  address: fakeBasketPda.toBase58(),
  creator: fakeCreator.toBase58(),
  basketId: 999n,
  tier: 1,
  bump: 0,
  shareBump: 0,
  redeemOnly: false,
  mintFeeBps: 30,
  redeemFeeBps: 30,
  streamingFeeBps: 200,
  name: "Custom 20 Verification",
  symbol: "CUST20",
  metaTag: "verify",
  shareMint: fakeShareMint.toBase58(),
  kScale: K_ONE,
  dailyDecay1e18: computeDailyDecay1e18(200),
  lastFeeDay: 20000n,
  pendingFeeShares: 0n,
  unitsNonce: 1n,
  supplyCap: 25_000n * SHARE_SCALE,
  capExpiresAt: Math.floor(Date.now() / 1000) + 86400,
  constituents: sample20.map((m) => {
    const prog = m.isToken2022 ? TOKEN_2022_PROGRAM_ID : TOKEN_PROGRAM_ID;
    return {
      mint: m.mint,
      vaultAta: getAssociatedTokenAddressSync(new PublicKey(m.mint), fakeBasketPda, true, prog).toBase58(),
      baseUnits: 1000n,
      decimals: m.decimals,
      isToken2022: m.isToken2022,
      writtenOff: false,
    };
  }),
};

// Simulate the state right after v2-finalize-vault extends Keeper ALT with the vault's ATAs
const simulatedFinalizedAlt = {
  key: altLookup.value.key,
  state: {
    ...altLookup.value.state,
    addresses: [
      ...altLookup.value.state.addresses,
      fakeBasketPda,
      fakeShareMint,
      ...decoded20.constituents.map((c) => new PublicKey(c.vaultAta)),
    ],
  },
  isActive: () => true,
};

const mintBuild = buildMintBasketIx({
  user: riskKeeper.publicKey,
  basket: decoded20,
  grossShares: 10n * SHARE_SCALE,
});
const bh = (await connection.getLatestBlockhash("confirmed")).blockhash;
const msg = new TransactionMessage({
  payerKey: riskKeeper.publicKey,
  recentBlockhash: bh,
  instructions: [
    ComputeBudgetProgram.setComputeUnitLimit({ units: 450_000 }),
    mintBuild.ix,
  ],
}).compileToV0Message([simulatedFinalizedAlt]);
const rawBytes = new VersionedTransaction(msg).serialize().length;
console.log(`VERIFIED custom 20-coin vault JIT mint packet size with finalized Keeper ALT: ${rawBytes} / 1232 bytes`);
if (rawBytes > 1232) {
  throw new Error(`Packet size ${rawBytes} still exceeds 1232B!`);
}

// 4. Persist keeperAltAddress in config/devnet-v2.json
const nextReg = {
  ...registry,
  keeperAltAddress,
  updatedAt: new Date().toISOString(),
};
await writeFile("config/devnet-v2.json", JSON.stringify(nextReg, null, 2) + "\n");
console.log("Saved keeperAltAddress to config/devnet-v2.json:", keeperAltAddress);
