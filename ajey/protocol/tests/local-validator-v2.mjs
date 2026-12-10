// End-to-end local validator integration suite for `ajey_vault_v2`.
// Verifies mixed SPL + Token-2022 atomic minting, on-chain extension & authority guards,
// supply cap bounds, unconditional 2-step burn-then-claim exit + rent refund,
// 60/40 creator fee splitter, decaying SOL zap escrow, and timelocked rebalance + guardian veto.
import { createRequire } from "node:module";
import assert from "node:assert/strict";
import {
  K_ONE,
  SHARE_SCALE,
  TIER_CREATOR_STATIC,
  TIER_FLAGSHIP,
  V2_IX_DISCRIMINATORS,
  VAULT_V2_PROGRAM_ID,
  buildBurnForClaimIx,
  buildClaimConstituentsIx,
  buildCreateBasketIx,
  buildDistributeFeesIx,
  buildInitializeGovernanceIx,
  buildMintBasketIx,
  buildOpenZapOrderIx,
  buildProposeAdminTransferIx,
  buildAcceptAdminTransferIx,
  buildRotateRolesIx,
  decodeBasket,
  decodeGovernanceConfig,
  decodeProtocolConfig,
  deriveConfigPda,
  deriveRebalanceProposalPda,
  encodeBool,
  encodeI64,
  encodeU16,
  encodeU32,
  encodeU64,
} from "../../lib/solana/vault-v2.ts";

const require = createRequire(new URL("../../package.json", import.meta.url));
const {
  AddressLookupTableProgram,
  ComputeBudgetProgram,
  Connection,
  Keypair,
  SystemProgram,
  Transaction,
  TransactionInstruction,
  TransactionMessage,
  VersionedTransaction,
  sendAndConfirmTransaction,
} = require("@solana/web3.js");
const {
  ExtensionType,
  TOKEN_2022_PROGRAM_ID,
  TOKEN_PROGRAM_ID,
  createInitializeMetadataPointerInstruction,
  createInitializeMintInstruction,
  createInitializeTransferFeeConfigInstruction,
  createMint,
  getAccount,
  getAssociatedTokenAddressSync,
  getMintLen,
  getOrCreateAssociatedTokenAccount,
  mintTo,
} = require("@solana/spl-token");

const connection = new Connection("http://127.0.0.1:18999", "confirmed");

const admin = Keypair.generate();
const guardian = Keypair.generate();
const riskKeeper = Keypair.generate();
const treasury = Keypair.generate();
const hostRecipient = Keypair.generate();
const creator = Keypair.generate();
const user = Keypair.generate();
const filler = Keypair.generate();

const meta = (pubkey, isWritable = false, isSigner = false) => ({
  pubkey,
  isWritable,
  isSigner,
});

async function airdrop(kp, sol = 10) {
  const sig = await connection.requestAirdrop(kp.publicKey, sol * 1_000_000_000);
  await connection.confirmTransaction(sig, "confirmed");
}

async function sendIxs(ixs, signers) {
  const hasCompute = ixs.some((ix) =>
    ix.programId.equals(ComputeBudgetProgram.programId),
  );
  const tx = new Transaction();
  if (!hasCompute) {
    tx.add(ComputeBudgetProgram.setComputeUnitLimit({ units: 500_000 }));
  }
  tx.add(...ixs);
  return sendAndConfirmTransaction(connection, tx, signers, {
    commitment: "confirmed",
  });
}

async function rejects(fn, label) {
  let failed = false;
  try {
    await fn();
  } catch (err) {
    failed = true;
    assert.match(String(err), /custom program error|AnchorError|failed/i);
  }
  assert.ok(failed, `Expected rejection: ${label}`);
  console.log(`PASS reject: ${label}`);
}

await Promise.all([
  airdrop(admin, 10),
  airdrop(guardian, 2),
  airdrop(riskKeeper, 5),
  airdrop(treasury, 1),
  airdrop(hostRecipient, 1),
  airdrop(creator, 10),
  airdrop(user, 10),
  airdrop(filler, 10),
]);

// 1. Initialize ProtocolConfig
const configPda = deriveConfigPda();
await sendIxs(
  [
    new TransactionInstruction({
      programId: VAULT_V2_PROGRAM_ID,
      keys: [
        meta(admin.publicKey, true, true),
        meta(configPda, true, false),
        meta(SystemProgram.programId, false, false),
      ],
      data: Buffer.concat([
        Buffer.from(V2_IX_DISCRIMINATORS.initialize_config),
        guardian.publicKey.toBuffer(),
        riskKeeper.publicKey.toBuffer(),
        treasury.publicKey.toBuffer(),
        encodeU16(20), // 0.20% zap protocol fee
        encodeU16(80), // 0.80% max host fee
        encodeU16(50), // 0.50% max mint/redeem fee
        encodeU16(500), // 5.00% max streaming fee
        encodeU16(6000), // 60/40 creator split
        encodeBool(false), // allow riskKeeper faucet mints in devnet mode
      ]),
    }),
  ],
  [admin],
);
console.log("PASS initialize_config");

// 2. Create 4 classic SPL mints + 1 Token-2022 MetadataPointer mint + 1 disallowed Token-2022 TransferFee mint
const splMints = [];
for (let i = 0; i < 4; i++) {
  const m = await createMint(
    connection,
    admin,
    riskKeeper.publicKey,
    null,
    6,
    Keypair.generate(),
    undefined,
    TOKEN_PROGRAM_ID,
  );
  splMints.push(m);
}

async function createMetadataPointerToken2022Mint() {
  const kp = Keypair.generate();
  const mintLen = getMintLen([ExtensionType.MetadataPointer]);
  const lamports = await connection.getMinimumBalanceForRentExemption(mintLen);
  await sendIxs(
    [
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
        6,
        riskKeeper.publicKey,
        null,
        TOKEN_2022_PROGRAM_ID,
      ),
    ],
    [admin, kp],
  );
  return kp.publicKey;
}

async function createTransferFeeToken2022Mint() {
  const kp = Keypair.generate();
  const mintLen = getMintLen([ExtensionType.TransferFeeConfig]);
  const lamports = await connection.getMinimumBalanceForRentExemption(mintLen);
  await sendIxs(
    [
      SystemProgram.createAccount({
        fromPubkey: admin.publicKey,
        newAccountPubkey: kp.publicKey,
        space: mintLen,
        lamports,
        programId: TOKEN_2022_PROGRAM_ID,
      }),
      createInitializeTransferFeeConfigInstruction(
        kp.publicKey,
        admin.publicKey,
        admin.publicKey,
        100,
        BigInt(1_000_000),
        TOKEN_2022_PROGRAM_ID,
      ),
      createInitializeMintInstruction(
        kp.publicKey,
        6,
        riskKeeper.publicKey,
        null,
        TOKEN_2022_PROGRAM_ID,
      ),
    ],
    [admin, kp],
  );
  return kp.publicKey;
}

const t22CleanMint = await createMetadataPointerToken2022Mint();
const t22FeeMint = await createTransferFeeToken2022Mint();
const frozenAuthMint = await createMint(
  connection,
  admin,
  riskKeeper.publicKey,
  admin.publicKey,
  6,
);

// 3. Verify on-chain rejection of TransferFee Token-2022 & active freeze authority
await rejects(async () => {
  const bad = buildCreateBasketIx({
    creator: creator.publicKey,
    basketId: 901n,
    tier: TIER_CREATOR_STATIC,
    name: "Bad Tax Basket",
    symbol: "BADTAX",
    metaTag: "bad",
    mintFeeBps: 25,
    redeemFeeBps: 25,
    streamingFeeBps: 200,
    initialSupplyCapShares: 10_000n * SHARE_SCALE,
    constituents: [
      ...splMints.map((m) => ({ mint: m, baseUnits: 2n * SHARE_SCALE, isToken2022: false })),
      { mint: t22FeeMint, baseUnits: 2n * SHARE_SCALE, isToken2022: true },
    ],
  });
  await sendIxs([bad.ix], [creator]);
}, "Token-2022 TransferFeeConfig extension rejected");

await rejects(async () => {
  const bad = buildCreateBasketIx({
    creator: creator.publicKey,
    basketId: 902n,
    tier: TIER_CREATOR_STATIC,
    name: "Bad Freeze Basket",
    symbol: "BADFRZ",
    metaTag: "bad",
    mintFeeBps: 25,
    redeemFeeBps: 25,
    streamingFeeBps: 200,
    initialSupplyCapShares: 10_000n * SHARE_SCALE,
    constituents: [
      ...splMints.map((m) => ({ mint: m, baseUnits: 2n * SHARE_SCALE, isToken2022: false })),
      { mint: frozenAuthMint, baseUnits: 2n * SHARE_SCALE, isToken2022: false },
    ],
  });
  await sendIxs([bad.ix], [creator]);
}, "Active freeze authority rejected");

// 4. Create CreatorStatic basket (4 SPL + 1 Token-2022 MetadataPointer) & Flagship basket
const constituents = [
  ...splMints.map((m, idx) => ({
    mint: m,
    baseUnits: BigInt(idx + 2) * SHARE_SCALE,
    isToken2022: false,
  })),
  {
    mint: t22CleanMint,
    baseUnits: 5n * SHARE_SCALE,
    isToken2022: true,
  },
];

const createdCreator = buildCreateBasketIx({
  creator: creator.publicKey,
  basketId: 1n,
  tier: TIER_CREATOR_STATIC,
  name: "AI Agents Meta",
  symbol: "AIMETA",
  metaTag: "ai-agents",
  mintFeeBps: 50, // 0.50% mint fee -> easy to verify 60/40 split!
  redeemFeeBps: 50,
  streamingFeeBps: 200,
  initialSupplyCapShares: 500n * SHARE_SCALE,
  constituents,
});
await sendIxs([createdCreator.ix, ...createdCreator.ataInitIxs], [creator]);
console.log("PASS create_basket (CreatorStatic with mixed SPL + Token-2022)");

const createdFlagship = buildCreateBasketIx({
  creator: admin.publicKey,
  basketId: 1n,
  tier: TIER_FLAGSHIP,
  name: "The Culture 20 Devnet",
  symbol: "CULT20",
  metaTag: "cult20",
  mintFeeBps: 10,
  redeemFeeBps: 10,
  streamingFeeBps: 200,
  initialSupplyCapShares: 50_000n * SHARE_SCALE,
  constituents,
});
await sendIxs([createdFlagship.ix, ...createdFlagship.ataInitIxs], [admin]);
console.log("PASS create_basket (Flagship)");

// 5. Fund user & filler with constituent tokens (SPL + Token-2022)
for (const actor of [user, filler]) {
  for (const c of constituents) {
    const prog = c.isToken2022 ? TOKEN_2022_PROGRAM_ID : TOKEN_PROGRAM_ID;
    const ata = await getOrCreateAssociatedTokenAccount(
      connection,
      admin,
      c.mint,
      actor.publicKey,
      false,
      "confirmed",
      undefined,
      prog,
    );
    await mintTo(
      connection,
      admin,
      c.mint,
      ata.address,
      riskKeeper,
      100_000n * SHARE_SCALE,
      [],
      undefined,
      prog,
    );
  }
}

// 6. Atomic In-Kind Mint on CreatorStatic basket (100 shares, 0.50% mint fee => 99.5 shares to user, 0.5 pending fee)
const rawBasketAcc = await connection.getAccountInfo(createdCreator.basketPda);
let basketState = decodeBasket(createdCreator.basketPda, rawBasketAcc.data);
assert.equal(basketState.kScale, K_ONE);

const mintBuild = buildMintBasketIx({
  user: user.publicKey,
  basket: basketState,
  grossShares: 100n * SHARE_SCALE,
});
await sendIxs([...mintBuild.preIxs, mintBuild.ix], [user]);

const userShareAta = (
  await getOrCreateAssociatedTokenAccount(
    connection,
    user,
    createdCreator.shareMintPda,
    user.publicKey,
  )
).address;
const userShareBalAfterMint = (await getAccount(connection, userShareAta)).amount;
assert.equal(userShareBalAfterMint, 99_500_000n); // 100 - 0.5% fee
console.log("PASS mint_basket atomic across SPL + Token-2022");

// Reject mint exceeding supply_cap (cap = 500 shares; attempting 450 more => 550 > 500)
basketState = decodeBasket(
  createdCreator.basketPda,
  (await connection.getAccountInfo(createdCreator.basketPda)).data,
);
await rejects(async () => {
  const over = buildMintBasketIx({
    user: user.publicKey,
    basket: basketState,
    grossShares: 450n * SHARE_SCALE,
  });
  await sendIxs([...over.preIxs, over.ix], [user]);
}, "Exceeding basket supply_cap rejected");

// 7. Unconditional 2-step Burn-then-Claim exit (even when minting is paused!)
await sendIxs(
  [
    new TransactionInstruction({
      programId: VAULT_V2_PROGRAM_ID,
      keys: [
        meta(guardian.publicKey, false, true),
        meta(configPda, true, false),
      ],
      data: Buffer.concat([
        Buffer.from(V2_IX_DISCRIMINATORS.set_mint_pause),
        encodeBool(true),
      ]),
    }),
  ],
  [guardian],
);

const burnBuild = buildBurnForClaimIx({
  redeemer: user.publicKey,
  basket: basketState,
  burnShares: 20n * SHARE_SCALE,
  claimNonce: 1n,
});
await sendIxs([burnBuild.ix], [user]);

// Claim slices 0,1,2 first, then slices 3,4 (including Token-2022 index 4) and verify claim PDA closes!
const claimPart1 = buildClaimConstituentsIx({
  caller: user.publicKey,
  redeemer: user.publicKey,
  basket: basketState,
  claimPda: burnBuild.claimPda,
  indices: [0, 1, 2],
});
await sendIxs([...claimPart1.ataInitIxs, claimPart1.ix], [user]);
assert.ok(await connection.getAccountInfo(burnBuild.claimPda), "Claim PDA stays open after partial claim");

const claimPart2 = buildClaimConstituentsIx({
  caller: user.publicKey,
  redeemer: user.publicKey,
  basket: basketState,
  claimPda: burnBuild.claimPda,
  indices: [3, 4],
});
await sendIxs([...claimPart2.ataInitIxs, claimPart2.ix], [user]);
assert.equal(
  await connection.getAccountInfo(burnBuild.claimPda),
  null,
  "Claim PDA closed and rent refunded after final slice claimed",
);
console.log("PASS unconditional burn_for_claim + multi-batch claim_constituents (while mint_paused=true)");

// Unpause minting as admin
await sendIxs(
  [
    new TransactionInstruction({
      programId: VAULT_V2_PROGRAM_ID,
      keys: [
        meta(admin.publicKey, false, true),
        meta(configPda, true, false),
      ],
      data: Buffer.concat([
        Buffer.from(V2_IX_DISCRIMINATORS.set_mint_pause),
        encodeBool(false),
      ]),
    }),
  ],
  [admin],
);

// 8. Verify 60/40 creator / protocol fee splitter (`distribute_fees`)
// Total pending_fee_shares = 500,000 (mint) + 100,000 (burn) = 600,000 raw shares =>
// 60% creator = 360,000, 40% treasury = 240,000!
basketState = decodeBasket(
  createdCreator.basketPda,
  (await connection.getAccountInfo(createdCreator.basketPda)).data,
);
assert.equal(basketState.pendingFeeShares, 600_000n);
const distBuild = buildDistributeFeesIx({
  caller: user.publicKey,
  basket: basketState,
  treasury: treasury.publicKey,
});
await sendIxs([...distBuild.preIxs, distBuild.ix], [user]);

const creatorFeeAta = await getOrCreateAssociatedTokenAccount(
  connection,
  admin,
  createdCreator.shareMintPda,
  creator.publicKey,
);
const treasuryFeeAta = await getOrCreateAssociatedTokenAccount(
  connection,
  admin,
  createdCreator.shareMintPda,
  treasury.publicKey,
);
assert.equal((await getAccount(connection, creatorFeeAta.address)).amount, 360_000n);
assert.equal((await getAccount(connection, treasuryFeeAta.address)).amount, 240_000n);
console.log("PASS distribute_fees 60/40 creator/protocol split");

// 9. Filler mints shares, user opens SOL Zap order, filler fills Zap order (0.20% proto + 0.30% host SOL fee)
basketState = decodeBasket(
  createdCreator.basketPda,
  (await connection.getAccountInfo(createdCreator.basketPda)).data,
);
const fillerMint = buildMintBasketIx({
  user: filler.publicKey,
  basket: basketState,
  grossShares: 50n * SHARE_SCALE,
});
await sendIxs([...fillerMint.preIxs, fillerMint.ix], [filler]);

const zapLamports = 1_000_000_000n; // 1 SOL
const zapOpen = buildOpenZapOrderIx({
  buyer: user.publicKey,
  basketPda: createdCreator.basketPda,
  hostFeeRecipient: hostRecipient.publicKey,
  orderId: 42n,
  lamportsIn: zapLamports,
  startSharesOut: 10n * SHARE_SCALE,
  minSharesOut: 9_800_000n,
  durationSeconds: 300,
  hostFeeBps: 30, // 0.30%
});
await sendIxs([zapOpen.ix], [user]);

const treasurySolBefore = BigInt(await connection.getBalance(treasury.publicKey));
const hostSolBefore = BigInt(await connection.getBalance(hostRecipient.publicKey));
const fillerShareAta = (
  await getOrCreateAssociatedTokenAccount(
    connection,
    filler,
    createdCreator.shareMintPda,
    filler.publicKey,
  )
).address;

await sendIxs(
  [
    new TransactionInstruction({
      programId: VAULT_V2_PROGRAM_ID,
      keys: [
        meta(filler.publicKey, true, true),
        meta(user.publicKey, true, false),
        meta(treasury.publicKey, true, false),
        meta(hostRecipient.publicKey, true, false),
        meta(configPda, false, false),
        meta(createdCreator.basketPda, false, false),
        meta(zapOpen.zapOrderPda, true, false),
        meta(fillerShareAta, true, false),
        meta(userShareAta, true, false),
        meta(TOKEN_PROGRAM_ID, false, false),
      ],
      data: Buffer.concat([
        Buffer.from(V2_IX_DISCRIMINATORS.fill_zap_order),
        encodeU64(10n * SHARE_SCALE),
      ]),
    }),
  ],
  [filler],
);

const treasurySolAfter = BigInt(await connection.getBalance(treasury.publicKey));
const hostSolAfter = BigInt(await connection.getBalance(hostRecipient.publicKey));
assert.equal(treasurySolAfter - treasurySolBefore, 2_000_000n); // 0.20% of 1 SOL
assert.equal(hostSolAfter - hostSolBefore, 3_000_000n); // 0.30% of 1 SOL
assert.equal(await connection.getAccountInfo(zapOpen.zapOrderPda), null);
console.log("PASS open_zap_order + fill_zap_order decaying quote & unsplit SOL routing");

// 10. Timelocked rebalance gate: rejected on CreatorStatic, accepted on Flagship, vetoed by Guardian
await rejects(async () => {
  const propPda = deriveRebalanceProposalPda(createdCreator.basketPda, 1n);
  await sendIxs(
    [
      new TransactionInstruction({
        programId: VAULT_V2_PROGRAM_ID,
        keys: [
          meta(riskKeeper.publicKey, true, true),
          meta(configPda, false, false),
          meta(createdCreator.basketPda, false, false),
          meta(propPda, true, false),
          meta(SystemProgram.programId, false, false),
        ],
        data: Buffer.concat([
          Buffer.from(V2_IX_DISCRIMINATORS.propose_rebalance),
          encodeU64(1n),
          encodeU32(5),
          ...constituents.map((c) => encodeU64(c.baseUnits)),
          encodeI64(86_400),
        ]),
      }),
    ],
    [riskKeeper],
  );
}, "CreatorStatic basket rejects rebalance proposal");

const flagshipPropPda = deriveRebalanceProposalPda(createdFlagship.basketPda, 1n);
await sendIxs(
  [
    new TransactionInstruction({
      programId: VAULT_V2_PROGRAM_ID,
      keys: [
        meta(riskKeeper.publicKey, true, true),
        meta(configPda, false, false),
        meta(createdFlagship.basketPda, false, false),
        meta(flagshipPropPda, true, false),
        meta(SystemProgram.programId, false, false),
      ],
      data: Buffer.concat([
        Buffer.from(V2_IX_DISCRIMINATORS.propose_rebalance),
        encodeU64(1n),
        encodeU32(5),
        ...constituents.map((c) => encodeU64(c.baseUnits + SHARE_SCALE / 2n)),
        encodeI64(86_400),
      ]),
    }),
  ],
  [riskKeeper],
);

await sendIxs(
  [
    new TransactionInstruction({
      programId: VAULT_V2_PROGRAM_ID,
      keys: [
        meta(guardian.publicKey, false, true),
        meta(configPda, false, false),
        meta(flagshipPropPda, true, false),
      ],
      data: Buffer.from(V2_IX_DISCRIMINATORS.veto_rebalance),
    }),
  ],
  [guardian],
);
console.log("PASS Flagship 24h timelocked rebalance proposal + Guardian veto");

// 11. Full 20-constituent CULT20 benchmark (19 classic SPL + 1 Token-2022 ANSEM) atomic single-tx mint via v0 + ALT
const extraSplMints = [];
for (let i = 0; i < 15; i++) {
  extraSplMints.push(
    await createMint(
      connection,
      admin,
      riskKeeper.publicKey,
      null,
      6,
      Keypair.generate(),
      undefined,
      TOKEN_PROGRAM_ID,
    ),
  );
}
const all19Spl = [...splMints, ...extraSplMints];
const cult20Specs = [
  ...all19Spl.map((m) => ({ mint: m, baseUnits: SHARE_SCALE, isToken2022: false })),
  { mint: t22CleanMint, baseUnits: 2n * SHARE_SCALE, isToken2022: true },
];
assert.equal(cult20Specs.length, 20);

const cult20Created = buildCreateBasketIx({
  creator: admin.publicKey,
  basketId: 20n,
  tier: TIER_FLAGSHIP,
  name: "CULT20 Full 20 Benchmark",
  symbol: "CULT20",
  metaTag: "cult20",
  mintFeeBps: 10,
  redeemFeeBps: 10,
  streamingFeeBps: 200,
  initialSupplyCapShares: 100_000n * SHARE_SCALE,
  constituents: cult20Specs,
});

const slot = Math.max(1, (await connection.getSlot("confirmed")) - 1);
const [createAltIx, altPk] = AddressLookupTableProgram.createLookupTable({
  authority: admin.publicKey,
  payer: admin.publicKey,
  recentSlot: slot,
});
await sendIxs([createAltIx], [admin]);

const altAddresses = [
  configPda,
  cult20Created.basketPda,
  cult20Created.shareMintPda,
  TOKEN_PROGRAM_ID,
  TOKEN_2022_PROGRAM_ID,
  SystemProgram.programId,
  ...cult20Specs.map((c) => c.mint),
  ...cult20Specs.map((c) =>
    getAssociatedTokenAddressSync(
      c.mint,
      cult20Created.basketPda,
      true,
      c.isToken2022 ? TOKEN_2022_PROGRAM_ID : TOKEN_PROGRAM_ID,
    ),
  ),
];
for (let i = 0; i < altAddresses.length; i += 20) {
  await sendIxs(
    [
      AddressLookupTableProgram.extendLookupTable({
        payer: admin.publicKey,
        authority: admin.publicKey,
        lookupTable: altPk,
        addresses: altAddresses.slice(i, i + 20),
      }),
    ],
    [admin],
  );
}
await airdrop(admin, 1);
await airdrop(admin, 1);

const altObj = await connection.getAddressLookupTable(altPk);
const createBh = await connection.getLatestBlockhash("confirmed");
const createV0Msg = new TransactionMessage({
  payerKey: admin.publicKey,
  recentBlockhash: createBh.blockhash,
  instructions: [
    ComputeBudgetProgram.setComputeUnitLimit({ units: 450_000 }),
    cult20Created.ix,
  ],
}).compileToV0Message(altObj.value ? [altObj.value] : []);
const createVTx = new VersionedTransaction(createV0Msg);
createVTx.sign([admin]);
console.log(`CULT20 20-token create_basket packet size: ${createVTx.serialize().length} / 1232 bytes`);
const createSig = await connection.sendTransaction(createVTx, { skipPreflight: false });
await connection.confirmTransaction({ signature: createSig, ...createBh }, "confirmed");

for (let i = 0; i < cult20Created.ataInitIxs.length; i += 8) {
  await sendIxs(cult20Created.ataInitIxs.slice(i, i + 8), [admin]);
}

for (const m of extraSplMints) {
  const ata = await getOrCreateAssociatedTokenAccount(
    connection,
    admin,
    m,
    user.publicKey,
  );
  await mintTo(connection, admin, m, ata.address, riskKeeper, 50_000n * SHARE_SCALE);
}

const cult20Decoded = decodeBasket(
  cult20Created.basketPda,
  (await connection.getAccountInfo(cult20Created.basketPda)).data,
);
const mint20 = buildMintBasketIx({
  user: user.publicKey,
  basket: cult20Decoded,
  grossShares: 10n * SHARE_SCALE,
});
const latestBh = await connection.getLatestBlockhash("confirmed");
const v0Msg = new TransactionMessage({
  payerKey: user.publicKey,
  recentBlockhash: latestBh.blockhash,
  instructions: [...mint20.preIxs, mint20.ix],
}).compileToV0Message(altObj.value ? [altObj.value] : []);
const vTx = new VersionedTransaction(v0Msg);
vTx.sign([user]);
const rawSize = vTx.serialize().length;
console.log(`CULT20 20-token atomic mint packet size: ${rawSize} / 1232 bytes`);
assert.ok(rawSize <= 1232, `Packet size ${rawSize} exceeded 1232B limit`);
const sig20 = await connection.sendTransaction(vTx, { skipPreflight: false });
await connection.confirmTransaction({ signature: sig20, ...latestBh }, "confirmed");
const userCult20ShareAta = getAssociatedTokenAddressSync(
  cult20Created.shareMintPda,
  user.publicKey,
);
assert.equal((await getAccount(connection, userCult20ShareAta)).amount, 9_990_000n);
console.log("PASS 20-constituent (19 SPL + 1 Token-2022) single-tx atomic mint!");

// Stage 12: Distributed 5-Role Governance, Separation of Duties & 2-Step Admin Handover
console.log("Stage 12: Verifying 5-role Separation of Duties & 2-step Admin Transfer...");
await rejects(
  () =>
    sendIxs(
      [
        buildInitializeGovernanceIx({
          admin: admin.publicKey,
          newGuardian: admin.publicKey, // illegal collision with admin!
          newRiskKeeper: riskKeeper.publicKey,
          newTreasury: treasury.publicKey,
          hostFeeRecipient: hostRecipient.publicKey,
        }).ix,
      ],
      [admin],
    ),
  "colliding admin == guardian must reject",
);

const initGov = buildInitializeGovernanceIx({
  admin: admin.publicKey,
  newGuardian: guardian.publicKey,
  newRiskKeeper: riskKeeper.publicKey,
  newTreasury: treasury.publicKey,
  hostFeeRecipient: hostRecipient.publicKey,
});
await sendIxs([initGov.ix], [admin]);

const nextMultisigAdmin = Keypair.generate();
await airdrop(nextMultisigAdmin, 1);

await sendIxs(
  [
    buildProposeAdminTransferIx({
      admin: admin.publicKey,
      proposedAdmin: nextMultisigAdmin.publicKey,
    }),
  ],
  [admin],
);

// Wrong signer cannot hijack pending admin transfer
await rejects(
  () =>
    sendIxs(
      [buildAcceptAdminTransferIx({ newAdmin: user.publicKey })],
      [user],
    ),
  "unauthorized accept_admin_transfer must reject",
);

await sendIxs(
  [buildAcceptAdminTransferIx({ newAdmin: nextMultisigAdmin.publicKey })],
  [nextMultisigAdmin],
);

const rotatedTreasury = Keypair.generate();
await sendIxs(
  [
    buildRotateRolesIx({
      admin: nextMultisigAdmin.publicKey,
      newGuardian: guardian.publicKey,
      newRiskKeeper: riskKeeper.publicKey,
      newTreasury: rotatedTreasury.publicKey,
      newHostFeeRecipient: hostRecipient.publicKey,
    }),
  ],
  [nextMultisigAdmin],
);

const updatedCfg = decodeProtocolConfig((await connection.getAccountInfo(deriveConfigPda())).data);
const updatedGov = decodeGovernanceConfig((await connection.getAccountInfo(initGov.governancePda)).data);
assert.equal(updatedCfg.admin, nextMultisigAdmin.publicKey.toBase58());
assert.equal(updatedCfg.treasury, rotatedTreasury.publicKey.toBase58());
assert.equal(updatedGov.pendingAdmin, null);
assert.equal(updatedGov.hostFeeRecipient, hostRecipient.publicKey.toBase58());
assert.equal(updatedGov.roleRotationsCount, 3n);
console.log("PASS 5-role Separation of Duties & 2-step Admin Transfer!");

console.log("ALL ajey_vault_v2 VALIDATOR INTEGRATION TESTS PASSED");
