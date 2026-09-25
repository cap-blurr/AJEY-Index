import { Connection } from "@solana/web3.js";
import { stat, writeFile } from "node:fs/promises";
const rpc = process.env.COST_RPC_URL ?? "https://api.mainnet-beta.solana.com";
const connection = new Connection(rpc, "confirmed");
const binaryBytes = (await stat("protocol/target/deploy/ajey.so")).size;
const headroomBytes = Math.ceil(binaryBytes * 1.2);
const sizes = {
  program: 36,
  programDataExact: binaryBytes + 45,
  programDataWith20PercentHeadroom: headroomBytes + 45,
  transientBuffer: binaryBytes + 37,
  indexVault: 405,
  market: 243,
  position: 88,
  tokenMint: 82,
  tokenAccount: 165,
};
const rentLamports = {};
for (const [key, size] of Object.entries(sizes))
  rentLamports[key] = await connection.getMinimumBalanceForRentExemption(size);
const writeTransactions = Math.ceil(binaryBytes / 900);
const report = {
  observedAt: new Date().toISOString(),
  network: "mainnet-beta",
  rpc,
  binaryBytes,
  headroomBytes,
  sizes,
  rentLamports,
  estimatedWriteTransactions: writeTransactions,
  estimatedBaseFeeLamports: writeTransactions * 5000,
  notes: [
    "Rent is refundable only when a supported account-close operation is executed; Ajey vault/market/position accounts currently have no close instruction.",
    "Fees vary with signatures, priority fees and retries. Buffer rent is temporary and reclaimed during a successful deploy; keep extra wallet headroom.",
    "Mainnet token liquidity, security audits, RPC, monitoring and hosting are separate costs.",
  ],
};
await writeFile(
  "docs/deployment-costs.json",
  JSON.stringify(report, null, 2) + "\n",
);
console.log(JSON.stringify(report, null, 2));
