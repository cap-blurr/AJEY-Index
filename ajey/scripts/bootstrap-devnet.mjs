import { readFile, writeFile, mkdir } from "node:fs/promises";
import { createHash } from "node:crypto";
import {
  Connection,
  Keypair,
  PublicKey,
  Transaction,
  TransactionInstruction,
  SystemProgram,
  ComputeBudgetProgram,
  sendAndConfirmTransaction,
} from "@solana/web3.js";
import {
  TOKEN_PROGRAM_ID,
  createMint,
  getOrCreateAssociatedTokenAccount,
  mintTo,
  getAccount,
  getMint,
} from "@solana/spl-token";
// This bootstrap deliberately refuses every network except devnet.
const connection = new Connection(
  process.env.SOLANA_RPC_URL ?? "https://api.devnet.solana.com",
  "confirmed",
);
if (
  (await connection.getGenesisHash()) !==
  "EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG"
)
  throw new Error("Devnet only");
await mkdir("protocol/.keys", { recursive: true, mode: 0o700 });
async function wallet(name) {
  const path = `protocol/.keys/${name}.json`;
  try {
    return Keypair.fromSecretKey(
      Uint8Array.from(JSON.parse(await readFile(path, "utf8"))),
    );
  } catch (e) {
    if (e.code !== "ENOENT") throw e;
    const key = Keypair.generate();
    await writeFile(path, JSON.stringify([...key.secretKey]), {
      mode: 0o600,
      flag: "wx",
    });
    return key;
  }
}
const payer = await wallet("devnet-deployer"),
  operator = await wallet("devnet-operator");
const registry = JSON.parse(await readFile("config/devnet.json", "utf8"));
const program = new PublicKey(registry.programId);
const executable = await connection.getAccountInfo(program);
if (!executable?.executable)
  throw new Error("Deploy the program before bootstrapping");
const S = 1_000_000n,
  u64 = (n) => {
    const b = Buffer.alloc(8);
    b.writeBigUInt64LE(BigInt(n));
    return b;
  },
  u32 = (n) => {
    const b = Buffer.alloc(4);
    b.writeUInt32LE(n);
    return b;
  },
  u16 = (n) => {
    const b = Buffer.alloc(2);
    b.writeUInt16LE(n);
    return b;
  };
const a = (pubkey, isWritable = false, isSigner = false) => ({
  pubkey,
  isWritable,
  isSigner,
});
const pda = (...seeds) =>
  PublicKey.findProgramAddressSync(
    seeds.map((s) => (typeof s === "string" ? Buffer.from(s) : s)),
    program,
  )[0];
async function call(name, keys, data = [], extra = []) {
  const ix = new TransactionInstruction({
    programId: program,
    keys,
    data: Buffer.concat([
      createHash("sha256").update(`global:${name}`).digest().subarray(0, 8),
      ...data,
    ]),
  });
  const signature = await sendAndConfirmTransaction(
    connection,
    new Transaction().add(
      ComputeBudgetProgram.setComputeUnitLimit({ units: 400000 }),
      ix,
    ),
    [payer, ...extra],
    { commitment: "confirmed" },
  );
  console.log(name, signature);
  return signature;
}
async function mint(name) {
  const pair = await wallet(name);
  if (!(await connection.getAccountInfo(pair.publicKey)))
    await createMint(connection, payer, operator.publicKey, null, 6, pair);
  const state = await getMint(connection, pair.publicKey);
  if (
    state.decimals !== 6 ||
    !state.mintAuthority?.equals(operator.publicKey) ||
    state.freezeAuthority
  )
    throw new Error(`Invalid ${name}`);
  return pair.publicKey;
}
async function ata(mint, owner = payer.publicKey) {
  return (
    await getOrCreateAssociatedTokenAccount(
      connection,
      payer,
      mint,
      owner,
      true,
    )
  ).address;
}
const mintA = await mint("test-meme-a"),
  mintB = await mint("test-meme-b"),
  loan = await mint("test-usdc");
const vault = pda("index", payer.publicKey.toBuffer(), u64(1)),
  share = pda("shares", vault.toBuffer());
if (!(await connection.getAccountInfo(vault)))
  await call(
    "create_index",
    [
      a(payer.publicKey, true, true),
      a(vault, true),
      a(share, true),
      a(TOKEN_PROGRAM_ID),
      a(SystemProgram.programId),
      a(mintA),
      a(mintB),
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
await ata(mintA, vault);
await ata(mintB, vault);
const market = pda(
    "market",
    payer.publicKey.toBuffer(),
    share.toBuffer(),
    loan.toBuffer(),
  ),
  supply = pda("supply", market.toBuffer());
if (!(await connection.getAccountInfo(market)))
  await call(
    "create_market",
    [
      a(payer.publicKey, true, true),
      a(vault),
      a(share),
      a(share),
      a(loan),
      a(market, true),
      a(supply, true),
      a(TOKEN_PROGRAM_ID),
      a(SystemProgram.programId),
    ],
    [operator.publicKey.toBuffer(), u16(1000)],
  );
const reserve = await ata(loan, market);
await ata(share, market);
const userLoan = await ata(loan),
  userSupply = await ata(supply);
if ((await getMint(connection, supply)).supply === 0n) {
  await mintTo(connection, payer, loan, userLoan, operator, 100000n * S);
  await call(
    "supply",
    [
      a(payer.publicKey, false, true),
      a(market, true),
      a(supply, true),
      a(userLoan, true),
      a(userSupply, true),
      a(reserve, true),
      a(TOKEN_PROGRAM_ID),
    ],
    [u64(100000n * S), u64(100000n * S)],
  );
}
await call(
  "update_nav",
  [a(operator.publicKey, false, true), a(market, true)],
  [u64(S), u64(0)],
  [operator],
);
Object.assign(registry, {
  status: "deployed",
  vault: vault.toBase58(),
  market: market.toBase58(),
  shareMint: share.toBase58(),
  loanMint: loan.toBase58(),
  supplyMint: supply.toBase58(),
  components: [
    {
      mint: mintA.toBase58(),
      units: String(2n * S),
      symbol: "tDOG",
      decimals: 6,
    },
    {
      mint: mintB.toBase58(),
      units: String(3n * S),
      symbol: "tCAT",
      decimals: 6,
    },
  ],
  operator: operator.publicKey.toBase58(),
  deployedAt: new Date().toISOString(),
});
await writeFile("config/devnet.json", JSON.stringify(registry, null, 2) + "\n");
console.log(
  "Verified devnet registry saved. Seed loan liquidity:",
  String((await getAccount(connection, reserve)).amount),
);
