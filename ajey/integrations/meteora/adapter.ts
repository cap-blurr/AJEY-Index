import type DLMMClass from "@meteora-ag/dlmm";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const DLMM = require("@meteora-ag/dlmm").default as typeof DLMMClass;
import { Connection, PublicKey, Transaction } from "@solana/web3.js";
import BN from "bn.js";
/** Build an unsigned, exact-in swap for a single verified pool. Never signs or sends.
 * The caller must present all amounts to the wallet user and simulate before submission.
 * Sequential basket trades are NOT atomic. Persist/reconcile each signature before retrying.
 */
export async function buildMeteoraSwap(args: {
  rpcUrl: string;
  pool: string;
  inputMint: string;
  outputMint: string;
  owner: string;
  amountRaw: string;
  slippageBps: number;
}) {
  if (
    !/^\d+$/.test(args.amountRaw) ||
    BigInt(args.amountRaw) <= 0n ||
    BigInt(args.amountRaw) > 18446744073709551615n
  )
    throw new Error("Invalid raw input amount");
  if (
    !Number.isInteger(args.slippageBps) ||
    args.slippageBps < 1 ||
    args.slippageBps > 100
  )
    throw new Error("Slippage must be between 1 and 100 bps");
  const connection = new Connection(args.rpcUrl, "confirmed");
  const pool = await DLMM.create(connection, new PublicKey(args.pool), {
    cluster: "mainnet-beta",
  });
  const input = new PublicKey(args.inputMint),
    output = new PublicKey(args.outputMint),
    owner = new PublicKey(args.owner);
  const swapForY = input.equals(pool.tokenX.publicKey);
  if (
    !(swapForY
      ? output.equals(pool.tokenY.publicKey)
      : input.equals(pool.tokenY.publicKey) &&
        output.equals(pool.tokenX.publicKey))
  )
    throw new Error("Pool mints do not match the requested route");
  const arrays = await pool.getBinArrayForSwap(swapForY);
  const amount = new BN(args.amountRaw);
  const quote = pool.swapQuote(
    amount,
    swapForY,
    new BN(args.slippageBps),
    arrays,
    false,
  );
  if (!quote.consumedInAmount.eq(amount) || quote.minOutAmount.lte(new BN(0)))
    throw new Error("Full fill unavailable");
  const transaction: Transaction = await pool.swap({
    inToken: input,
    outToken: output,
    inAmount: quote.consumedInAmount,
    minOutAmount: quote.minOutAmount,
    lbPair: pool.pubkey,
    user: owner,
    binArraysPubkey: quote.binArraysPubkey,
  });
  return {
    transaction,
    pool: pool.pubkey.toBase58(),
    inputMint: input.toBase58(),
    outputMint: output.toBase58(),
    inputRaw: quote.consumedInAmount.toString(),
    minimumOutputRaw: quote.minOutAmount.toString(),
    expectedOutputRaw: quote.outAmount.toString(),
    quotedAt: Date.now(),
    expiresAt: Date.now() + 15_000,
  };
}
