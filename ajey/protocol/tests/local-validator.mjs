// Local validator only. Uses ephemeral funded test accounts, never a saved wallet.
import { createRequire } from "node:module";
import { createHash } from "node:crypto";
import assert from "node:assert/strict";
const require = createRequire(new URL("../../package.json", import.meta.url));
const {
  Connection,
  Keypair,
  PublicKey,
  Transaction,
  TransactionInstruction,
  SystemProgram,
  sendAndConfirmTransaction,
  ComputeBudgetProgram,
} = require("@solana/web3.js");
const {
  TOKEN_PROGRAM_ID,
  createMint,
  getOrCreateAssociatedTokenAccount,
  mintTo,
  getAccount,
  getMint,
} = require("@solana/spl-token");
const connection = new Connection("http://127.0.0.1:18999", "confirmed");
const user = Keypair.generate(),
  stranger = Keypair.generate();
const program = new PublicKey("8mjyXdPBveBo8rPXZfU7f1gSynXbt94njsthoFHtSGZF");
const S = 1_000_000n;
const u64 = (n) => {
  const b = Buffer.alloc(8);
  b.writeBigUInt64LE(BigInt(n));
  return b;
};
const u32 = (n) => {
  const b = Buffer.alloc(4);
  b.writeUInt32LE(n);
  return b;
};
const u16 = (n) => {
  const b = Buffer.alloc(2);
  b.writeUInt16LE(n);
  return b;
};
const account = (pubkey, isWritable = false, isSigner = false) => ({
  pubkey,
  isWritable,
  isSigner,
});
const pda = (...seeds) =>
  PublicKey.findProgramAddressSync(
    seeds.map((s) => (typeof s === "string" ? Buffer.from(s) : s)),
    program,
  )[0];
async function call(name, keys, data = [], signer = user) {
  const ix = new TransactionInstruction({
    programId: program,
    keys,
    data: Buffer.concat([
      createHash("sha256").update(`global:${name}`).digest().subarray(0, 8),
      ...data,
    ]),
  });
  return sendAndConfirmTransaction(
    connection,
    new Transaction().add(
      ComputeBudgetProgram.setComputeUnitLimit({ units: 400000 }),
      ix,
    ),
    [signer],
    { commitment: "confirmed" },
  );
}
async function rejects(action, label) {
  let rejected = false;
  try {
    await action();
  } catch (e) {
    rejected = true;
    assert.match(String(e), /custom program error|AnchorError|failed/i);
  }
  assert.ok(rejected, label);
  console.log(`PASS ${label}`);
}
async function ata(mint, owner = user.publicKey) {
  return (
    await getOrCreateAssociatedTokenAccount(connection, user, mint, owner, true)
  ).address;
}
async function balance(a) {
  return (await getAccount(connection, a)).amount;
}
const drop = await connection.requestAirdrop(user.publicKey, 10_000_000_000);
await connection.confirmTransaction(drop, "confirmed");
const drop2 = await connection.requestAirdrop(
  stranger.publicKey,
  1_000_000_000,
);
await connection.confirmTransaction(drop2, "confirmed");
const mintA = await createMint(connection, user, user.publicKey, null, 6),
  mintB = await createMint(connection, user, user.publicKey, null, 6),
  usdc = await createMint(connection, user, user.publicKey, null, 6);
const userA = await ata(mintA),
  userB = await ata(mintB),
  userUSDC = await ata(usdc);
await mintTo(connection, user, mintA, userA, user, 1000n * S);
await mintTo(connection, user, mintB, userB, user, 1000n * S);
await mintTo(connection, user, usdc, userUSDC, user, 10000n * S);
const vault = pda("index", user.publicKey.toBuffer(), u64(1)),
  shareMint = pda("shares", vault.toBuffer());
await call(
  "create_index",
  [
    account(user.publicKey, true, true),
    account(vault, true),
    account(shareMint, true),
    account(TOKEN_PROGRAM_ID),
    account(SystemProgram.programId),
    account(mintA),
    account(mintB),
  ],
  [
    u64(1),
    u32(2),
    mintA.toBuffer(),
    u64(2n * S),
    mintB.toBuffer(),
    u64(3n * S),
  ],
);
const frozen = await createMint(
  connection,
  user,
  user.publicKey,
  user.publicKey,
  6,
);
const frozenVault = pda("index", user.publicKey.toBuffer(), u64(2)),
  frozenShare = pda("shares", frozenVault.toBuffer());
await rejects(
  () =>
    call(
      "create_index",
      [
        account(user.publicKey, true, true),
        account(frozenVault, true),
        account(frozenShare, true),
        account(TOKEN_PROGRAM_ID),
        account(SystemProgram.programId),
        account(frozen),
      ],
      [u64(2), u32(1), frozen.toBuffer(), u64(S)],
    ),
  "reject freeze authority in basket",
);
const userShares = await ata(shareMint),
  reserveA = await ata(mintA, vault),
  reserveB = await ata(mintB, vault);
const indexKeys = [
  account(user.publicKey, false, true),
  account(vault),
  account(shareMint, true),
  account(userShares, true),
  account(TOKEN_PROGRAM_ID),
  account(userA, true),
  account(reserveA, true),
  account(userB, true),
  account(reserveB, true),
];
await call("mint_index", indexKeys, [u64(100n * S)]);
assert.equal(await balance(userShares), 100n * S);
assert.equal(await balance(reserveA), 200n * S);
assert.equal(await balance(reserveB), 300n * S);
console.log("PASS atomic index mint and backing");
const badKeys = [...indexKeys];
badKeys[6] = account(userA, true);
await rejects(
  () => call("mint_index", badKeys, [u64(S)]),
  "reject forged reserve",
);
assert.equal(await balance(userShares), 100n * S);
const beforeA = await balance(userA);
const wrongLast = [...indexKeys];
wrongLast[8] = account(userB, true);
await rejects(
  () => call("mint_index", wrongLast, [u64(S)]),
  "roll back earlier transfers when final reserve is invalid",
);
assert.equal(await balance(userA), beforeA);
assert.equal(await balance(userShares), 100n * S);
await call("redeem_index", indexKeys, [u64(10n * S)]);
assert.equal(await balance(userShares), 90n * S);
assert.equal(await balance(reserveA), 180n * S);
console.log("PASS in-kind redemption");
const market = pda(
    "market",
    user.publicKey.toBuffer(),
    shareMint.toBuffer(),
    usdc.toBuffer(),
  ),
  supplyMint = pda("supply", market.toBuffer());
await call(
  "create_market",
  [
    account(user.publicKey, true, true),
    account(vault),
    account(shareMint),
    account(shareMint),
    account(usdc),
    account(market, true),
    account(supplyMint, true),
    account(TOKEN_PROGRAM_ID),
    account(SystemProgram.programId),
  ],
  [user.publicKey.toBuffer(), u16(1000)],
);
const loanReserve = await ata(usdc, market),
  collateralReserve = await ata(shareMint, market),
  userSupply = await ata(supplyMint);
const supplyKeys = [
  account(user.publicKey, false, true),
  account(market, true),
  account(supplyMint, true),
  account(userUSDC, true),
  account(userSupply, true),
  account(loanReserve, true),
  account(TOKEN_PROGRAM_ID),
];
await call("supply", supplyKeys, [u64(1000n * S), u64(1000n * S)]);
assert.equal(await balance(userSupply), 1000n * S);
console.log("PASS lending supply receipt");
const supplyBefore = await balance(userUSDC);
await rejects(
  () => call("supply", supplyKeys, [u64(S), u64(2n * S)]),
  "reject supply below minimum output",
);
assert.equal(await balance(userUSDC), supplyBefore);
await rejects(
  () => call("withdraw_supply", supplyKeys, [u64(S), u64(2n * S)]),
  "reject withdrawal below minimum output",
);
const position = pda("position", market.toBuffer(), user.publicKey.toBuffer());
await call("open_position", [
  account(user.publicKey, true, true),
  account(market),
  account(position, true),
  account(SystemProgram.programId),
]);
const borrowerKeys = [
  account(user.publicKey, false, true),
  account(market, true),
  account(position, true),
  account(userUSDC, true),
  account(userShares, true),
  account(loanReserve, true),
  account(collateralReserve, true),
  account(TOKEN_PROGRAM_ID),
];
await call("add_collateral", borrowerKeys, [u64(80n * S)]);
assert.equal(await balance(collateralReserve), 80n * S);
await rejects(
  () => call("borrow", borrowerKeys, [u64(S)]),
  "reject missing NAV",
);
await rejects(
  () =>
    call(
      "update_nav",
      [account(stranger.publicKey, false, true), account(market, true)],
      [u64(S), u64(0)],
      stranger,
    ),
  "reject unauthorized NAV publisher",
);
await call(
  "update_nav",
  [account(user.publicKey, false, true), account(market, true)],
  [u64(S), u64(0)],
);
await rejects(
  () =>
    call(
      "update_nav",
      [account(user.publicKey, false, true), account(market, true)],
      [u64(S), u64(S / 50n)],
    ),
  "reject excessive oracle confidence interval",
);
await call("borrow", borrowerKeys, [u64(28n * S)]);
assert.equal(await balance(loanReserve), 972n * S);
console.log("PASS collateralized borrow");
await rejects(
  () => call("borrow", borrowerKeys, [u64(S)]),
  "reject excessive LTV",
);
await rejects(
  () => call("release_collateral", borrowerKeys, [u64(S)]),
  "reject unsafe collateral release",
);
const strangerLoan = await ata(usdc, stranger.publicKey),
  strangerCollateral = await ata(shareMint, stranger.publicKey);
await mintTo(connection, user, usdc, strangerLoan, user, 100n * S);
const unauthorized = [
  account(stranger.publicKey, false, true),
  account(market, true),
  account(position, true),
  account(strangerLoan, true),
  account(strangerCollateral, true),
  account(loanReserve, true),
  account(collateralReserve, true),
  account(TOKEN_PROGRAM_ID),
];
await rejects(
  () => call("release_collateral", unauthorized, [u64(S)], stranger),
  "reject foreign position ownership",
);
await rejects(
  () => call("repay", borrowerKeys, [u64(S), u64(1)]),
  "reject repayment beyond maximum amount",
);
const liquidationKeys = [
  account(stranger.publicKey, false, true),
  account(market, true),
  account(position, true),
  account(strangerLoan, true),
  account(strangerCollateral, true),
  account(loanReserve, true),
  account(collateralReserve, true),
  account(TOKEN_PROGRAM_ID),
];
await rejects(
  () =>
    call(
      "liquidate",
      liquidationKeys,
      [u64(10n * S), u64(11n * S), u64(1)],
      stranger,
    ),
  "reject healthy liquidation",
);
await call(
  "update_nav",
  [account(user.publicKey, false, true), account(market, true)],
  [u64(S / 2n), u64(0)],
);
await call(
  "liquidate",
  liquidationKeys,
  [u64(10n * S), u64(11n * S), u64(20n * S)],
  stranger,
);
assert.ok((await balance(strangerCollateral)) >= 20n * S);
console.log("PASS unhealthy liquidation with bonus");
// Position layout: discriminator + market + owner + collateral + debt shares.
const positionData = (await connection.getAccountInfo(position)).data;
const remaining = positionData.readBigUInt64LE(80);
await call("repay", borrowerKeys, [u64(remaining), u64(30n * S)]);
const after = (await connection.getAccountInfo(position)).data;
assert.equal(after.readBigUInt64LE(80), 0n);
await call("release_collateral", borrowerKeys, [
  u64(after.readBigUInt64LE(72)),
]);
assert.equal(await balance(collateralReserve), 0n);
console.log("PASS repay debt shares and release collateral");
await call("withdraw_supply", supplyKeys, [u64(1000n * S), u64(1000n * S)]);
assert.equal(await balance(userSupply), 0n);
assert.equal((await getMint(connection, supplyMint)).supply, 0n);
console.log("PASS supplier withdrawal after repayment");
console.log(
  "All local-validator integration checks passed. No public network or real funds used.",
);

// Exercise the exact browser transaction builder against real local program execution.
const { buildAction, readSnapshot } = await import(
  "../../lib/solana/client.ts"
);
const cfg = {
  network: "devnet",
  status: "deployed",
  transactionsEnabled: true,
  programId: program.toBase58(),
  vault: vault.toBase58(),
  market: market.toBase58(),
  shareMint: shareMint.toBase58(),
  loanMint: usdc.toBase58(),
  supplyMint: supplyMint.toBase58(),
  components: [
    { mint: mintA.toBase58(), units: String(2n * S), symbol: "A", decimals: 6 },
    { mint: mintB.toBase58(), units: String(3n * S), symbol: "B", decimals: 6 },
  ],
};
// Only this local harness substitutes genesis identity; shipped clients always verify devnet.
connection.getGenesisHash = async () =>
  "EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG";
async function browserAction(action, amount) {
  const snapshot = await readSnapshot(connection, cfg, user.publicKey);
  const built = await buildAction(
    connection,
    cfg,
    user.publicKey,
    action,
    amount,
    snapshot,
  );
  await sendAndConfirmTransaction(connection, built.transaction, [user]);
  console.log("PASS browser builder " + action);
}
await browserAction("mint", 10n * S);
await browserAction("redeem", S);
await browserAction("supply", 100n * S);
await browserAction("collateral", 10n * S);
await call(
  "update_nav",
  [account(user.publicKey, false, true), account(market, true)],
  [u64(S), u64(0)],
);
await browserAction("borrow", 2n * S);
await browserAction("repay", 3n * S);
await browserAction("release", 10n * S);
const final = await readSnapshot(connection, cfg, user.publicKey);
assert.equal(final.position.debtShares, 0n);
await browserAction("withdraw", final.supplyBalance);
console.log("Browser client lifecycle verified on local validator.");
