import { readFile } from "node:fs/promises";
import { Keypair } from "@solana/web3.js";

if (typeof window !== "undefined") {
  throw new Error("lib/server/devnet-operator.ts is server-only.");
}

export async function loadOperatorKeypair(): Promise<Keypair | null> {
  if (process.env.DEVNET_OPERATOR_SECRET) {
    try {
      const parsed = JSON.parse(process.env.DEVNET_OPERATOR_SECRET);
      if (Array.isArray(parsed) && parsed.length === 64) {
        return Keypair.fromSecretKey(Uint8Array.from(parsed));
      }
    } catch {
      // fallback to local gitignored keyfile
    }
  }
  try {
    const raw = JSON.parse(await readFile("protocol/.keys/devnet-operator.json", "utf8"));
    return Keypair.fromSecretKey(Uint8Array.from(raw));
  } catch {
    return null;
  }
}
