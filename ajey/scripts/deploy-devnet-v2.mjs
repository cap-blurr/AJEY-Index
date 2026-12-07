// Deploys `ajey_vault_v2` exclusively to Solana Devnet, verifies executable status,
// and triggers `scripts/bootstrap-devnet-v2.mjs` to initialize ProtocolConfig,
// the 20-constituent CULT20 Vault (19 SPL + 1 Token-2022 ANSEM + ALT), and AI-META Creator Vault.
import { Connection, Keypair, PublicKey } from "@solana/web3.js";
import { readFile, stat, writeFile } from "node:fs/promises";
import { spawnSync } from "node:child_process";

const DEVNET_GENESIS = "EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG";
const rpc = process.env.SOLANA_RPC_URL ?? "https://api.devnet.solana.com";
const connection = new Connection(rpc, "confirmed");

if ((await connection.getGenesisHash()) !== DEVNET_GENESIS) {
  throw new Error("Refusing non-devnet deployment.");
}

const config = JSON.parse(await readFile("config/devnet-v2.json", "utf8"));
const readKey = async (file) =>
  Keypair.fromSecretKey(Uint8Array.from(JSON.parse(await readFile(file, "utf8"))));

const payer = await readKey("protocol/.keys/devnet-deployer.json");
const program = await readKey("protocol/.keys/ajey-vault-v2-program.json");

if (program.publicKey.toBase58() !== config.programId) {
  throw new Error("Program keypair and config/devnet-v2.json programId mismatch.");
}

const binary = "protocol/target/deploy/ajey_vault_v2.so";
let size;
try {
  size = (await stat(binary)).size;
} catch {
  const built = spawnSync(
    "cargo-build-sbf",
    ["--manifest-path", "protocol/programs/ajey_vault_v2/Cargo.toml"],
    { stdio: "inherit" },
  );
  if (built.status !== 0) process.exit(built.status ?? 1);
  size = (await stat(binary)).size;
}

const maxLen = Math.ceil(size * 1.15);
const rent = await connection.getMinimumBalanceForRentExemption(maxLen + 45);
const required = rent + 150_000_000; // +0.15 SOL for mints + PDAs + ALT bootstrap
const balance = await connection.getBalance(payer.publicKey);

console.log(
  JSON.stringify(
    {
      network: "devnet",
      payer: payer.publicKey.toBase58(),
      programId: config.programId,
      binaryBytes: size,
      balanceSOL: Number((balance / 1e9).toFixed(4)),
      minimumBudgetSOL: Number((required / 1e9).toFixed(4)),
    },
    null,
    2,
  ),
);

const existingInfo = await connection.getAccountInfo(program.publicKey);
if (!existingInfo?.executable && balance < required) {
  throw new Error(
    `Fund devnet deployer ${payer.publicKey.toBase58()} with at least ${(required / 1e9).toFixed(2)} free devnet SOL (e.g. https://faucet.solana.com).`,
  );
}

const bufferPath = "protocol/.keys/devnet-v2-buffer.json";
try {
  await stat(bufferPath);
} catch {
  await writeFile(bufferPath, JSON.stringify([...Keypair.generate().secretKey]), {
    flag: "wx",
    mode: 0o600,
  });
}

const deployed = spawnSync(
  "solana",
  [
    "program",
    "deploy",
    binary,
    "--url",
    rpc,
    "--keypair",
    "protocol/.keys/devnet-deployer.json",
    "--program-id",
    "protocol/.keys/ajey-vault-v2-program.json",
    "--buffer",
    bufferPath,
    "--max-len",
    String(maxLen),
    "--with-compute-unit-price",
    "5000",
    "--max-sign-attempts",
    "15",
  ],
  { stdio: "inherit" },
);
if (deployed.status !== 0) process.exit(deployed.status ?? 1);

const info = await connection.getAccountInfo(new PublicKey(config.programId));
if (!info?.executable) {
  throw new Error("Deployed program account is not executable.");
}

const boot = spawnSync(
  process.execPath,
  ["--experimental-strip-types", "scripts/bootstrap-devnet-v2.mjs"],
  {
    stdio: "inherit",
    env: process.env,
  },
);
process.exit(boot.status ?? 1);
