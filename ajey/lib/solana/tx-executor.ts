import {
  Connection,
  Keypair,
  PublicKey,
  Transaction,
  VersionedTransaction,
  type AccountInfo,
} from "@solana/web3.js";
import { SHARE_SCALE } from "./vault-v2.ts";

export type SignableTx = Transaction | VersionedTransaction;

export type HttpStatusConn = {
  getSignatureStatuses: (
    signatures: string[],
    config?: { searchTransactionHistory: boolean },
  ) => Promise<{
    value: Array<{
      confirmationStatus?: string | null;
      err: unknown;
    } | null>;
  }>;
  getBlockHeight: (commitment?: "confirmed" | "finalized" | "processed") => Promise<number>;
};

export type ChunkedAccountsConn<T = AccountInfo<Buffer> | null> = {
  getMultipleAccountsInfo: (keys: PublicKey[]) => Promise<Array<T | null>>;
};

export type WalletActivityEntry = {
  signature: string;
  label: string;
  status: "confirmed" | "failed";
  timestamp: number;
  wallet: string;
  basketAddress?: string;
};

export function makeBrowserRpcConnection(): Connection {
  return new Connection(`${window.location.origin}/api/rpc`, {
    commitment: "confirmed",
    disableRetryOnRateLimit: true,
  });
}

/**
 * Pure HTTP transaction confirmation poller.
 * Never invokes @solana/web3.js `connection.confirmTransaction()`, which waits forever on a
 * synthesized `wss://.../api/rpc` WebSocket that Vercel serverless functions cannot serve.
 */
export async function confirmSignatureHttp(
  connection: HttpStatusConn,
  signature: string,
  lastValidBlockHeight: number,
  opts?: {
    pollIntervalMs?: number;
    maxPolls?: number;
    signal?: AbortSignal;
  },
): Promise<"confirmed" | "finalized"> {
  const pollIntervalMs = opts?.pollIntervalMs ?? 1_200;
  const maxPolls = opts?.maxPolls ?? 75; // ~90s ceiling

  const checkOnce = async (): Promise<"confirmed" | "finalized" | null> => {
    const res = await connection.getSignatureStatuses([signature], {
      searchTransactionHistory: true,
    });
    const status = res.value[0];
    if (!status) return null;
    if (status.err) {
      throw new Error(
        `Transaction failed on-chain: ${typeof status.err === "string" ? status.err : JSON.stringify(status.err)}`,
      );
    }
    if (status.confirmationStatus === "finalized") return "finalized";
    if (status.confirmationStatus === "confirmed") return "confirmed";
    return null;
  };

  for (let i = 0; i < maxPolls; i++) {
    if (opts?.signal?.aborted) {
      throw new Error("Transaction confirmation cancelled.");
    }
    try {
      const done = await checkOnce();
      if (done) return done;

      // Check expiry every 2nd poll after initial landing window
      if (i > 0 && i % 2 === 1) {
        const currentHeight = await connection.getBlockHeight("confirmed");
        if (currentHeight > lastValidBlockHeight) {
          // One final status check so a tx that landed on the final slot is never misreported as expired
          const finalCheck = await checkOnce();
          if (finalCheck) return finalCheck;
          throw new Error(
            `Transaction blockhash expired before confirmation (${signature.slice(0, 8)}…). Check Explorer or retry.`,
          );
        }
      }
    } catch (err) {
      if (
        err instanceof Error &&
        (/Transaction failed on-chain|blockhash expired|cancelled/i.test(err.message))
      ) {
        throw err;
      }
      // Transient HTTP error — keep polling until confirmed or expired
    }

    await new Promise((r) => setTimeout(r, pollIntervalMs));
  }

  // Final check after loop
  const lastTry = await checkOnce().catch(() => null);
  if (lastTry) return lastTry;
  throw new Error(
    `Transaction submitted (${signature.slice(0, 8)}…), still awaiting confirmation. Verify on Solana Explorer before retrying.`,
  );
}

/**
 * Guards wallet `signTransaction` against third-party security extensions (e.g. HashDit)
 * that occasionally swallow or stall a signing prompt without rejecting the promise.
 */
export async function withSigningTimeout<T>(
  promise: Promise<T>,
  timeoutMs = 75_000,
  signal?: AbortSignal,
): Promise<T> {
  if (signal?.aborted) {
    throw new Error("Transaction signature cancelled.");
  }
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(
        new Error(
          "Wallet approval timed out. If a security extension (like HashDit) intercepted the popup, dismiss it and click Retry.",
        ),
      );
    }, timeoutMs);

    const onAbort = () => {
      clearTimeout(timer);
      reject(new Error("Transaction signature cancelled."));
    };
    signal?.addEventListener("abort", onAbort, { once: true });

    promise.then(
      (val) => {
        clearTimeout(timer);
        signal?.removeEventListener("abort", onAbort);
        resolve(val);
      },
      (err) => {
        clearTimeout(timer);
        signal?.removeEventListener("abort", onAbort);
        reject(err);
      },
    );
  });
}

export async function signSendAndConfirmHttp<T extends SignableTx>(params: {
  connection: Connection;
  tx: T;
  lastValidBlockHeight: number;
  signTransaction: <U extends SignableTx>(tx: U) => Promise<U>;
  walletAddress?: string;
  label?: string;
  basketAddress?: string;
  signal?: AbortSignal;
  onStatus?: (msg: string) => void;
}): Promise<string> {
  params.onStatus?.("Waiting for wallet approval…");
  const signed = await withSigningTimeout(
    params.signTransaction(params.tx),
    75_000,
    params.signal,
  );
  params.onStatus?.("Broadcasting transaction to Solana Devnet…");
  const raw = signed.serialize();
  const signature = await params.connection.sendRawTransaction(raw, {
    skipPreflight: false,
    maxRetries: 3,
  });
  params.onStatus?.(`Confirming on Devnet (${signature.slice(0, 8)}…)…`);
  try {
    await confirmSignatureHttp(
      params.connection,
      signature,
      params.lastValidBlockHeight,
      { signal: params.signal },
    );
  } catch (err) {
    if (params.walletAddress && params.label) {
      recordWalletActivity(params.walletAddress, {
        signature,
        label: params.label,
        status: "failed",
        timestamp: Date.now(),
        wallet: params.walletAddress,
        basketAddress: params.basketAddress,
      });
    }
    throw err;
  }
  if (params.walletAddress && params.label) {
    recordWalletActivity(params.walletAddress, {
      signature,
      label: params.label,
      status: "confirmed",
      timestamp: Date.now(),
      wallet: params.walletAddress,
      basketAddress: params.basketAddress,
    });
  }
  return signature;
}

export type ServerTxConn = HttpStatusConn & {
  getLatestBlockhash: (
    commitment?: "confirmed" | "finalized" | "processed",
  ) => Promise<{ blockhash: string; lastValidBlockHeight: number }>;
  sendRawTransaction: (
    rawTransaction: Buffer | Uint8Array | Array<number>,
    options?: { skipPreflight?: boolean; maxRetries?: number },
  ) => Promise<string>;
};

/**
 * Pure HTTP server-side transaction sender & confirmer.
 * Eliminates `@solana/web3.js` `sendAndConfirmTransaction()`, which opens a WebSocket
 * `signatureSubscribe` that can stall and exceed Vercel's 30s serverless function limit.
 */
export async function sendAndConfirmServerTxHttp(
  connection: ServerTxConn,
  tx: Transaction | VersionedTransaction,
  signers: Keypair[],
  opts?: {
    lastValidBlockHeight?: number;
    pollIntervalMs?: number;
    maxPolls?: number;
    skipPreflight?: boolean;
  },
): Promise<string> {
  let lastValidBlockHeight = opts?.lastValidBlockHeight;
  if (tx instanceof Transaction) {
    const latest = await connection.getLatestBlockhash("confirmed");
    tx.feePayer = tx.feePayer ?? signers[0]?.publicKey;
    tx.recentBlockhash = latest.blockhash;
    tx.sign(...signers);
    lastValidBlockHeight = latest.lastValidBlockHeight;
  } else {
    if (lastValidBlockHeight === undefined) {
      const latest = await connection.getLatestBlockhash("confirmed");
      lastValidBlockHeight = latest.lastValidBlockHeight;
    }
    tx.sign(signers);
  }
  const raw = tx.serialize();
  const signature = await connection.sendRawTransaction(raw, {
    skipPreflight: opts?.skipPreflight ?? false,
    maxRetries: 3,
  });
  await confirmSignatureHttp(connection, signature, lastValidBlockHeight, {
    pollIntervalMs: opts?.pollIntervalMs ?? 900,
    maxPolls: opts?.maxPolls ?? 45,
  });
  return signature;
}

/**
 * Packs indivisible instruction groups (e.g. `[CreateATA(dest), MintTo(dest)]`) into
 * bounded transaction batches without ever splitting a dependent group across two
 * concurrent transactions.
 */
export function packInstructionGroups<T>(groups: T[][], maxPerBatch = 10): T[][] {
  const safeMax = Math.max(2, maxPerBatch);
  const batches: T[][] = [];
  let current: T[] = [];
  for (const group of groups) {
    if (group.length === 0) continue;
    if (current.length > 0 && current.length + group.length > safeMax) {
      batches.push(current);
      current = [];
    }
    current.push(...group);
  }
  if (current.length > 0) batches.push(current);
  return batches;
}

export async function getMultipleAccountsInfoChunked<T = AccountInfo<Buffer> | null>(
  connection: ChunkedAccountsConn<T>,
  pubkeys: PublicKey[],
  chunkSize = 100,
): Promise<Array<T | null>> {
  if (pubkeys.length === 0) return [];
  const safeChunk = Math.max(1, Math.min(100, chunkSize));
  const out: Array<T | null> = [];
  for (let i = 0; i < pubkeys.length; i += safeChunk) {
    const slice = pubkeys.slice(i, i + safeChunk);
    const batch = await connection.getMultipleAccountsInfo(slice);
    out.push(...batch);
  }
  return out;
}

export function buildWalletScopedStorageKey(baseKey: string, walletAddress: string): string {
  const scope = walletAddress.trim() || "guest";
  return `${baseKey}:${scope}`;
}

export function computeSafeSupplyCapWholeShares(params: {
  mintedSupplyRaw: bigint;
  pendingFeeSharesRaw: bigint;
  impliedDepthCapUsd: number;
  navPerShareUsd: number;
  minFloorWholeShares?: number;
}): number {
  const effectiveWhole = Math.ceil(
    Number(params.mintedSupplyRaw + params.pendingFeeSharesRaw) / Number(SHARE_SCALE),
  );
  const safeNav = Math.max(params.navPerShareUsd, 0.01);
  const depthWhole = Math.max(1_000, Math.round(params.impliedDepthCapUsd / safeNav));
  const floor = params.minFloorWholeShares ?? 5_000;
  return Math.max(floor, effectiveWhole + 1_000, depthWhole);
}

const ACTIVITY_BASE_KEY = "ajey-wallet-activity-v1";

export function loadWalletActivity(walletAddress: string): WalletActivityEntry[] {
  if (typeof window === "undefined" || !walletAddress) return [];
  try {
    const raw = localStorage.getItem(
      buildWalletScopedStorageKey(ACTIVITY_BASE_KEY, walletAddress),
    );
    const parsed = JSON.parse(raw || "[]");
    return Array.isArray(parsed) ? parsed.slice(0, 20) : [];
  } catch {
    return [];
  }
}

export function recordWalletActivity(
  walletAddress: string,
  entry: WalletActivityEntry,
): WalletActivityEntry[] {
  if (typeof window === "undefined" || !walletAddress) return [];
  const key = buildWalletScopedStorageKey(ACTIVITY_BASE_KEY, walletAddress);
  const existing = loadWalletActivity(walletAddress);
  const next = [entry, ...existing.filter((e) => e.signature !== entry.signature)].slice(0, 20);
  try {
    localStorage.setItem(key, JSON.stringify(next));
    window.dispatchEvent(new CustomEvent("ajey:activity-updated", { detail: { wallet: walletAddress } }));
  } catch {
    // ignore storage quota errors
  }
  return next;
}
