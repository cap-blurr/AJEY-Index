import { Connection, PublicKey } from "@solana/web3.js";

export const SPL_TOKEN_PROGRAM_ID = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
export const TOKEN_2022_PROGRAM_ID = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb";
export const DEFAULT_SOLANA_MAINNET_RPC = "https://api.mainnet-beta.solana.com";
export const SOLANA_TX_ACCOUNT_LIMIT = 64;

export type TokenStandard = "spl" | "token-2022" | "unknown";

export type AtomicMintBudget = {
  splCount: number;
  token2022Count: number;
  totalConstituents: number;
  sharedAccounts: number;
  rebalanceSolAccounts: number;
  totalAccounts: number;
  limit: number;
  fitsAtomicTx: boolean;
  headroom: number;
  maxToken2022AllowedAtSize: number;
};

export function computeAtomicMintBudget(args: {
  splCount: number;
  token2022Count: number;
  sharedAccounts?: number;
  includeSolRebalanceLeg?: boolean;
}): AtomicMintBudget {
  const splCount = Math.max(0, Math.trunc(args.splCount));
  const token2022Count = Math.max(0, Math.trunc(args.token2022Count));
  const sharedAccounts = Math.max(0, Math.trunc(args.sharedAccounts ?? 12));
  const rebalanceSolAccounts = args.includeSolRebalanceLeg ? 2 : 0;
  const totalConstituents = splCount + token2022Count;

  // Classic SPL uses 2 accounts per constituent (user ATA + vault ATA);
  // Token-2022 uses 3 accounts per constituent (adds mint for transfer_checked).
  const totalAccounts =
    sharedAccounts + rebalanceSolAccounts + splCount * 2 + token2022Count * 3;
  const headroom = SOLANA_TX_ACCOUNT_LIMIT - totalAccounts;

  // At fixed totalConstituents = spl + t22:
  // shared + rebalanceSol + 2 * totalConstituents + t22 <= 64
  const remainingForExtraMintAccounts =
    SOLANA_TX_ACCOUNT_LIMIT - sharedAccounts - rebalanceSolAccounts - 2 * totalConstituents;
  const maxToken2022AllowedAtSize = Math.max(
    0,
    Math.min(totalConstituents, remainingForExtraMintAccounts),
  );

  return {
    splCount,
    token2022Count,
    totalConstituents,
    sharedAccounts,
    rebalanceSolAccounts,
    totalAccounts,
    limit: SOLANA_TX_ACCOUNT_LIMIT,
    fitsAtomicTx: totalAccounts <= SOLANA_TX_ACCOUNT_LIMIT,
    headroom,
    maxToken2022AllowedAtSize,
  };
}

export type InspectedMint = {
  mint: string;
  standard: TokenStandard;
  ownerProgram: string | null;
  dataLength: number | null;
  hasExtensions: boolean;
  mintAuthorityActive: boolean | null;
  freezeAuthorityActive: boolean | null;
  decimals: number | null;
  error?: string;
};

function parseMintAccountBuffer(data: Buffer): {
  mintAuthorityActive: boolean | null;
  freezeAuthorityActive: boolean | null;
  decimals: number | null;
} {
  // Base SPL Token / Token-2022 Mint layout is 82 bytes:
  // [0..4) mintAuthorityOption (COption u32 LE), [4..36) mintAuthority,
  // [36..44) supply, [44] decimals (u8), [45] isInitialized,
  // [46..50) freezeAuthorityOption (COption u32 LE), [50..82) freezeAuthority.
  if (data.length < 82) {
    return {
      mintAuthorityActive: null,
      freezeAuthorityActive: null,
      decimals: null,
    };
  }
  const mintAuthorityOption = data.readUInt32LE(0);
  const decimals = data.readUInt8(44);
  const freezeAuthorityOption = data.readUInt32LE(46);
  return {
    mintAuthorityActive: mintAuthorityOption !== 0,
    freezeAuthorityActive: freezeAuthorityOption !== 0,
    decimals,
  };
}

export async function inspectSolanaMints(
  mints: string[],
  rpcUrl = process.env.SOLANA_MAINNET_RPC_URL?.trim() || DEFAULT_SOLANA_MAINNET_RPC,
  timeoutMs = 10_000,
): Promise<InspectedMint[]> {
  const uniqueMints = [...new Set(mints.map((m) => m.trim()).filter(Boolean))];
  if (!uniqueMints.length) return [];

  const pubkeys = uniqueMints.map((m) => new PublicKey(m));
  const connection = new Connection(rpcUrl, "confirmed");

  const results: InspectedMint[] = [];
  for (let i = 0; i < pubkeys.length; i += 100) {
    const batchKeys = pubkeys.slice(i, i + 100);
    const batchMints = uniqueMints.slice(i, i + 100);

    const infos = await Promise.race([
      connection.getMultipleAccountsInfo(batchKeys, "confirmed"),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error(`Solana RPC timed out after ${timeoutMs}ms`)), timeoutMs),
      ),
    ]);

    for (let j = 0; j < batchMints.length; j++) {
      const mint = batchMints[j];
      const info = infos[j];
      if (!info) {
        results.push({
          mint,
          standard: "unknown",
          ownerProgram: null,
          dataLength: null,
          hasExtensions: false,
          mintAuthorityActive: null,
          freezeAuthorityActive: null,
          decimals: null,
          error: "Mint account not found",
        });
        continue;
      }

      const ownerProgram = info.owner.toBase58();
      const standard: TokenStandard =
        ownerProgram === SPL_TOKEN_PROGRAM_ID
          ? "spl"
          : ownerProgram === TOKEN_2022_PROGRAM_ID
            ? "token-2022"
            : "unknown";
      const dataLength = info.data.length;
      const parsed = parseMintAccountBuffer(info.data);

      results.push({
        mint,
        standard,
        ownerProgram,
        dataLength,
        hasExtensions: standard === "token-2022" && dataLength > 82,
        mintAuthorityActive: parsed.mintAuthorityActive,
        freezeAuthorityActive: parsed.freezeAuthorityActive,
        decimals: parsed.decimals,
      });
    }
  }

  return results;
}
