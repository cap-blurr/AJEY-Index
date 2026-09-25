import {
  Connection,
  PublicKey,
  Transaction,
  VersionedTransaction,
  TransactionInstruction,
  SystemProgram,
  ComputeBudgetProgram,
  type AccountInfo,
} from "@solana/web3.js";
import {
  TOKEN_PROGRAM_ID,
  createAssociatedTokenAccountIdempotentInstruction,
  getAssociatedTokenAddressSync,
} from "@solana/spl-token";
import { Buffer } from "buffer";
import discriminators from "./discriminators.json" with { type: "json" };
import { ceilDiv, U64_MAX } from "./amounts.ts";
export type ProtocolConfig = {
  network: "devnet";
  programId: string;
  status: string;
  vault: string | null;
  market: string | null;
  shareMint: string | null;
  loanMint: string | null;
  supplyMint: string | null;
  components: {
    mint: string;
    units: string;
    symbol: string;
    decimals: number;
  }[];
  name: string;
  ticker: string;
  oracleMode: string;
  transactionsEnabled: boolean;
  rpcPath: string;
};
export type MarketState = {
  price: bigint;
  confidence: bigint;
  priceTime: number;
  cash: bigint;
  debt: bigint;
  debtShares: bigint;
  lastAccrual: number;
  aprBps: number;
  supply: bigint;
};
export type Snapshot = {
  market: MarketState;
  position: { collateral: bigint; debtShares: bigint } | null;
  receiptBalance: bigint;
  loanBalance: bigint;
  supplyBalance: bigint;
  componentBalances: bigint[];
  sol: bigint;
  slot: number;
};
export type ChainAction =
  | "mint"
  | "redeem"
  | "supply"
  | "withdraw"
  | "collateral"
  | "release"
  | "borrow"
  | "repay";
const GENESIS = "EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG";
export const key = (s: string) => new PublicKey(s);
const meta = (pubkey: PublicKey, isWritable = false, isSigner = false) => ({
  pubkey,
  isWritable,
  isSigner,
});
const u64 = (n: bigint) => {
  if (n < 0n || n > U64_MAX) throw new Error("Amount outside u64 range");
  const b = Buffer.alloc(8);
  b.writeBigUInt64LE(n);
  return b;
};
export function instruction(
  config: ProtocolConfig,
  name: keyof typeof discriminators,
  keys: ReturnType<typeof meta>[],
  args: bigint[] = [],
) {
  return new TransactionInstruction({
    programId: key(config.programId),
    keys,
    data: Buffer.concat([Buffer.from(discriminators[name]), ...args.map(u64)]),
  });
}
export function makeConnection() {
  return new Connection(`${window.location.origin}/api/rpc`, {
    commitment: "confirmed",
    disableRetryOnRateLimit: true,
  });
}
export function assertConfigured(
  c: ProtocolConfig,
): asserts c is ProtocolConfig & {
  vault: string;
  market: string;
  shareMint: string;
  loanMint: string;
  supplyMint: string;
} {
  if (
    c.network !== "devnet" ||
    c.status !== "deployed" ||
    !c.vault ||
    !c.market ||
    !c.shareMint ||
    !c.loanMint ||
    !c.supplyMint
  )
    throw new Error("The devnet market has not been deployed yet.");
}
function owned(
  info: AccountInfo<Buffer> | null,
  program: PublicKey,
  size: number,
  label: string,
): Buffer {
  if (!info || !info.owner.equals(program) || info.data.length < size)
    throw new Error(`${label} account failed verification.`);
  return info.data;
}
const tokenBalance = (
  info: AccountInfo<Buffer> | null,
  mint: PublicKey,
  owner: PublicKey,
) => {
  if (!info) return 0n;
  const d = owned(info, TOKEN_PROGRAM_ID, 165, "Token");
  if (
    !new PublicKey(d.subarray(0, 32)).equals(mint) ||
    !new PublicKey(d.subarray(32, 64)).equals(owner)
  )
    throw new Error("Token account mismatch");
  return d.readBigUInt64LE(64);
};
export async function readSnapshot(
  connection: Connection,
  c: ProtocolConfig,
  owner: PublicKey,
): Promise<Snapshot> {
  assertConfigured(c);
  const program = key(c.programId),
    market = key(c.market),
    share = key(c.shareMint),
    loan = key(c.loanMint),
    supply = key(c.supplyMint);
  const position = PublicKey.findProgramAddressSync(
    [Buffer.from("position"), market.toBuffer(), owner.toBuffer()],
    program,
  )[0];
  const mints = [share, loan, supply, ...c.components.map((x) => key(x.mint))];
  const addresses = [
    market,
    position,
    supply,
    ...mints.map((m) => getAssociatedTokenAddressSync(m, owner)),
  ];
  const [response, sol] = await Promise.all([
    connection.getMultipleAccountsInfoAndContext(addresses),
    connection.getBalance(owner),
  ]);
  const [mi, pi, si, ...tokens] = response.value;
  const d = owned(mi, program, 243, "Market");
  verifyDiscriminator(d, "Market");
  if (
    !new PublicKey(d.subarray(40, 72)).equals(share) ||
    !new PublicKey(d.subarray(72, 104)).equals(loan) ||
    !new PublicKey(d.subarray(104, 136)).equals(supply)
  )
    throw new Error("Market registry mismatch");
  const sd = owned(si, TOKEN_PROGRAM_ID, 82, "Supply mint");
  const m: MarketState = {
    price: d.readBigUInt64LE(168),
    confidence: d.readBigUInt64LE(176),
    priceTime: Number(d.readBigInt64LE(184)),
    cash: d.readBigUInt64LE(192),
    debt: d.readBigUInt64LE(200),
    debtShares: d.readBigUInt64LE(208),
    lastAccrual: Number(d.readBigInt64LE(216)),
    aprBps: d.readUInt16LE(240),
    supply: sd.readBigUInt64LE(36),
  };
  let p: Snapshot["position"] = null;
  if (pi) {
    const pd = owned(pi, program, 88, "Position");
    verifyDiscriminator(pd, "Position");
    if (
      !new PublicKey(pd.subarray(8, 40)).equals(market) ||
      !new PublicKey(pd.subarray(40, 72)).equals(owner)
    )
      throw new Error("Position owner mismatch");
    p = {
      collateral: pd.readBigUInt64LE(72),
      debtShares: pd.readBigUInt64LE(80),
    };
  }
  const balances = tokens.map((t, i) => tokenBalance(t, mints[i], owner));
  return {
    market: m,
    position: p,
    receiptBalance: balances[0],
    loanBalance: balances[1],
    supplyBalance: balances[2],
    componentBalances: balances.slice(3),
    sol: BigInt(sol),
    slot: response.context.slot,
  };
}
export function accruedDebt(
  m: MarketState,
  now = Math.floor(Date.now() / 1000),
) {
  const elapsed = BigInt(Math.max(0, now - m.lastAccrual));
  return m.debt + (m.debt * BigInt(m.aprBps) * elapsed) / (10000n * 31536000n);
}
export async function buildAction(
  connection: Connection,
  c: ProtocolConfig,
  owner: PublicKey,
  action: ChainAction,
  amount: bigint,
  snapshot: Snapshot,
) {
  assertConfigured(c);
  if (!c.transactionsEnabled)
    throw new Error("Transactions are not enabled for this deployment.");
  if (amount <= 0n || amount > U64_MAX) throw new Error("Invalid amount");
  if ((await connection.getGenesisHash()) !== GENESIS)
    throw new Error("RPC network mismatch. Expected Solana devnet.");
  const program = key(c.programId),
    vault = key(c.vault),
    market = key(c.market),
    share = key(c.shareMint),
    loan = key(c.loanMint),
    supply = key(c.supplyMint);
  const ua = (m: PublicKey) => getAssociatedTokenAddressSync(m, owner);
  const reserve = (m: PublicKey, v = market) =>
    getAssociatedTokenAddressSync(m, v, true);
  const position = PublicKey.findProgramAddressSync(
    [Buffer.from("position"), market.toBuffer(), owner.toBuffer()],
    program,
  )[0];
  const tx = new Transaction().add(
    ComputeBudgetProgram.setComputeUnitLimit({ units: 400000 }),
  );
  const required =
    action === "mint" || action === "redeem"
      ? [share, ...c.components.map((x) => key(x.mint))]
      : action === "supply" || action === "withdraw"
        ? [loan, supply]
        : [loan, share];
  for (const mint of required)
    tx.add(
      createAssociatedTokenAccountIdempotentInstruction(
        owner,
        ua(mint),
        owner,
        mint,
      ),
    );
  if (action === "mint" || action === "redeem") {
    const vi = await connection.getAccountInfo(vault);
    const vd = owned(vi, program, 85, "Index vault");
    verifyDiscriminator(vd, "IndexVault");
    const n = vd.readUInt32LE(81);
    if (vd.length < 85 + n * 40) throw new Error("Truncated index vault");
    if (
      n !== c.components.length ||
      n > 8 ||
      !new PublicKey(vd.subarray(48, 80)).equals(share)
    )
      throw new Error("Vault registry mismatch");
    c.components.forEach((comp, i) => {
      const offset = 85 + i * 40;
      if (
        !new PublicKey(vd.subarray(offset, offset + 32)).equals(
          key(comp.mint),
        ) ||
        vd.readBigUInt64LE(offset + 32) !== BigInt(comp.units)
      )
        throw new Error("Constituent registry mismatch");
    });
    tx.add(
      instruction(
        c,
        action === "mint" ? "mint_index" : "redeem_index",
        [
          meta(owner, false, true),
          meta(vault),
          meta(share, true),
          meta(ua(share), true),
          meta(TOKEN_PROGRAM_ID),
          ...c.components.flatMap((comp) => [
            meta(ua(key(comp.mint)), true),
            meta(reserve(key(comp.mint), vault), true),
          ]),
        ],
        [amount],
      ),
    );
  } else if (action === "supply" || action === "withdraw") {
    if (action === "withdraw" && snapshot.market.supply === 0n)
      throw new Error("There are no supply receipts to withdraw.");
    if (
      snapshot.market.supply > 0n &&
      snapshot.market.cash + snapshot.market.debt === 0n
    )
      throw new Error("This market is insolvent. New supply is disabled.");
    const debt = accruedDebt(snapshot.market);
    const shares =
      snapshot.market.supply === 0n
        ? amount
        : (amount * snapshot.market.supply) / (snapshot.market.cash + debt);
    const minimum =
      action === "supply"
        ? (shares * 9950n) / 10000n
        : (((amount * (snapshot.market.cash + debt)) / snapshot.market.supply) *
            9950n) /
          10000n;
    tx.add(
      instruction(
        c,
        action === "supply" ? "supply" : "withdraw_supply",
        [
          meta(owner, false, true),
          meta(market, true),
          meta(supply, true),
          meta(ua(loan), true),
          meta(ua(supply), true),
          meta(reserve(loan), true),
          meta(TOKEN_PROGRAM_ID),
        ],
        [amount, minimum],
      ),
    );
  } else {
    if (!snapshot.position)
      tx.add(
        instruction(c, "open_position", [
          meta(owner, true, true),
          meta(market),
          meta(position, true),
          meta(SystemProgram.programId),
        ]),
      );
    const instructionName = {
      collateral: "add_collateral",
      release: "release_collateral",
      borrow: "borrow",
      repay: "repay",
    } as const;
    let args = [amount];
    if (action === "repay") {
      const debt = accruedDebt(snapshot.market);
      const p = snapshot.position?.debtShares ?? 0n;
      if (!p || !snapshot.market.debtShares)
        throw new Error("This position has no debt.");
      const full = ceilDiv(p * debt, snapshot.market.debtShares);
      const debtShares =
        amount >= full ? p : (amount * snapshot.market.debtShares) / debt;
      if (!debtShares) throw new Error("Repayment is too small.");
      args = [debtShares, amount];
    }
    tx.add(
      instruction(
        c,
        instructionName[action],
        [
          meta(owner, false, true),
          meta(market, true),
          meta(position, true),
          meta(ua(loan), true),
          meta(ua(share), true),
          meta(reserve(loan), true),
          meta(reserve(share), true),
          meta(TOKEN_PROGRAM_ID),
        ],
        args,
      ),
    );
  }
  const blockhash = await connection.getLatestBlockhash();
  tx.feePayer = owner;
  tx.recentBlockhash = blockhash.blockhash;
  if (
    tx.serialize({ requireAllSignatures: false, verifySignatures: false })
      .length > 1232
  )
    throw new Error(
      "This transaction is too large. Prepare associated token accounts separately before retrying.",
    );
  const sim = await connection.simulateTransaction(
    new VersionedTransaction(tx.compileMessage()),
    { sigVerify: false },
  );
  if (sim.value.err) {
    const log = sim.value.logs?.find((l) => l.includes("Error Message:"));
    throw new Error(
      log?.split("Error Message:")[1]?.trim() ??
        `Simulation rejected: ${JSON.stringify(sim.value.err)}`,
    );
  }
  return { transaction: tx, ...blockhash };
}
export type PendingTx = {
  signature: string;
  owner: string;
  action: string;
  network: "devnet";
  createdAt: number;
  lastValidBlockHeight: number;
  status: "submitted" | "confirmed" | "failed" | "expired" | "unknown";
};
export async function confirmTransaction(
  connection: Connection,
  signature: string,
  lastValidBlockHeight: number,
): Promise<PendingTx["status"]> {
  for (let i = 0; i < 35; i++) {
    try {
      const status = (
        await connection.getSignatureStatuses([signature], {
          searchTransactionHistory: true,
        })
      ).value[0];
      if (status?.err) return "failed";
      if (
        status?.confirmationStatus === "confirmed" ||
        status?.confirmationStatus === "finalized"
      )
        return "confirmed";
      if ((await connection.getBlockHeight("confirmed")) > lastValidBlockHeight)
        return "expired";
    } catch {
      /* Preserve submitted status on transient RPC errors. */
    }
    await new Promise((r) => setTimeout(r, 1500));
  }
  return "unknown";
}

const accountDiscriminators = {
  Market: [219, 190, 213, 55, 0, 227, 198, 154],
  Position: [170, 188, 143, 228, 122, 64, 247, 208],
  IndexVault: [189, 184, 85, 21, 71, 235, 105, 178],
};
function verifyDiscriminator(
  data: Buffer,
  name: keyof typeof accountDiscriminators,
) {
  if (!data.subarray(0, 8).equals(Buffer.from(accountDiscriminators[name])))
    throw new Error(`Invalid ${name} discriminator`);
}
