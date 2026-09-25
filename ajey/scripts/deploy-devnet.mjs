import { Connection, Keypair, PublicKey } from "@solana/web3.js";
import { readFile, writeFile, stat } from "node:fs/promises";
import { spawnSync } from "node:child_process";
const rpc = process.env.SOLANA_RPC_URL ?? "https://api.devnet.solana.com";
const connection = new Connection(rpc, "confirmed");
if (
  (await connection.getGenesisHash()) !==
  "EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG"
)
  throw new Error("Refusing non-devnet deployment");
const config = JSON.parse(await readFile("config/devnet.json", "utf8"));
const readKey = async (file) =>
  Keypair.fromSecretKey(
    Uint8Array.from(JSON.parse(await readFile(file, "utf8"))),
  );
const payer = await readKey("protocol/.keys/devnet-deployer.json"),
  program = await readKey("protocol/.keys/ajey-program.json");
if (program.publicKey.toBase58() !== config.programId)
  throw new Error("Program key and registry mismatch");
const built = spawnSync(
  "cargo-build-sbf",
  ["--manifest-path", "protocol/programs/ajey/Cargo.toml"],
  { stdio: "inherit" },
);
if (built.status !== 0) process.exit(built.status ?? 1);
const binary = "protocol/target/deploy/ajey.so";
const size = (await stat(binary)).size;
const maxLen = Math.ceil(size * 1.2);
const rent = await connection.getMinimumBalanceForRentExemption(maxLen + 45);
const required = rent + 100_000_000;
const balance = await connection.getBalance(payer.publicKey);
console.log(
  JSON.stringify(
    {
      network: "devnet",
      payer: payer.publicKey.toBase58(),
      program: config.programId,
      binaryBytes: size,
      balanceSOL: balance / 1e9,
      minimumBudgetSOL: required / 1e9,
    },
    null,
    2,
  ),
);
if (balance < required)
  throw new Error(
    "Free devnet SOL funding is required; no mainnet funds will be used.",
  );
const bufferPath = "protocol/.keys/devnet-buffer.json";
try {
  await stat(bufferPath);
} catch {
  await writeFile(
    bufferPath,
    JSON.stringify([...Keypair.generate().secretKey]),
    { flag: "wx", mode: 0o600 },
  );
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
    "protocol/.keys/ajey-program.json",
    "--buffer",
    bufferPath,
    "--max-len",
    String(maxLen),
    "--use-rpc",
    "--max-sign-attempts",
    "5",
  ],
  { stdio: "inherit" },
);
if (deployed.status !== 0) process.exit(deployed.status ?? 1);
const info = await connection.getAccountInfo(new PublicKey(config.programId));
if (!info?.executable) throw new Error("Deployment not executable");
const boot = spawnSync(process.execPath, ["scripts/bootstrap-devnet.mjs"], {
  stdio: "inherit",
  env: process.env,
});
process.exit(boot.status ?? 1);
