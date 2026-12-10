import type { Transaction, VersionedTransaction } from "@solana/web3.js";

export type SignableSolanaTx = Transaction | VersionedTransaction;

export type InjectedSolanaProvider = {
  isPhantom?: boolean;
  isSolflare?: boolean;
  isBackpack?: boolean;
  isOkxWallet?: boolean;
  publicKey?: { toString(): string } | null;
  isConnected?: boolean;
  connect: (opts?: { onlyIfTrusted?: boolean }) => Promise<{ publicKey?: { toString(): string } } | void>;
  disconnect?: () => Promise<void>;
  signTransaction?: <T extends SignableSolanaTx>(transaction: T) => Promise<T>;
  signAllTransactions?: <T extends SignableSolanaTx>(transactions: T[]) => Promise<T[]>;
  on?: (event: string, cb: (arg?: unknown) => void) => void;
  off?: (event: string, cb: (arg?: unknown) => void) => void;
  removeListener?: (event: string, cb: (arg?: unknown) => void) => void;
};

export type WalletKind = "Phantom" | "Solflare" | "Backpack" | "OKX" | "Injected";

export type WalletOption = {
  kind: WalletKind;
  label: string;
  tagline: string;
  installUrl: string;
  accent: string;
  installed: boolean;
};

export const WALLET_STORAGE_KEY = "ajey-wallet-kind-v2";

type GlobalWalletWindow = Window & {
  phantom?: { solana?: InjectedSolanaProvider };
  solflare?: InjectedSolanaProvider;
  backpack?: { solana?: InjectedSolanaProvider } & InjectedSolanaProvider;
  okxwallet?: { solana?: InjectedSolanaProvider };
  solana?: InjectedSolanaProvider;
};

export function resolveProvider(kind: WalletKind): InjectedSolanaProvider | null {
  if (typeof window === "undefined") return null;
  const w = window as GlobalWalletWindow;

  if (kind === "Phantom") {
    if (w.phantom?.solana) return w.phantom.solana;
    if (w.solana?.isPhantom) return w.solana;
    return null;
  }
  if (kind === "Solflare") {
    if (w.solflare) return w.solflare;
    if (w.solana?.isSolflare) return w.solana;
    return null;
  }
  if (kind === "Backpack") {
    if (w.backpack?.solana) return w.backpack.solana;
    if (w.backpack && typeof w.backpack.connect === "function") return w.backpack;
    if (w.solana?.isBackpack) return w.solana;
    return null;
  }
  if (kind === "OKX") {
    if (w.okxwallet?.solana) return w.okxwallet.solana;
    return null;
  }
  if (kind === "Injected") {
    return w.solana ?? w.phantom?.solana ?? w.solflare ?? w.backpack?.solana ?? null;
  }
  return null;
}

export function discoverWalletOptions(): WalletOption[] {
  const base: Array<Omit<WalletOption, "installed">> = [
    {
      kind: "Phantom",
      label: "Phantom",
      tagline: "Most popular Solana wallet · v0 + Blinks ready",
      installUrl: "https://phantom.app/",
      accent: "#ab9ff2",
    },
    {
      kind: "Solflare",
      label: "Solflare",
      tagline: "Hardware & Devnet friendly Solana wallet",
      installUrl: "https://solflare.com/",
      accent: "#ff8a3d",
    },
    {
      kind: "Backpack",
      label: "Backpack",
      tagline: "xNFT & Solana trading wallet",
      installUrl: "https://backpack.app/",
      accent: "#ff3b5c",
    },
    {
      kind: "OKX",
      label: "OKX Wallet",
      tagline: "Multi-chain & Solana DEX wallet",
      installUrl: "https://www.okx.com/web3",
      accent: "#00e5ff",
    },
  ];

  const mapped = base.map((opt) => ({
    ...opt,
    installed: Boolean(resolveProvider(opt.kind)),
  }));

  const anyNamedInstalled = mapped.some((m) => m.installed);
  const fallbackInjected = resolveProvider("Injected");
  if (!anyNamedInstalled && fallbackInjected) {
    mapped.unshift({
      kind: "Injected",
      label: "Browser Solana Wallet",
      tagline: "Detected injected Solana provider",
      installUrl: "https://solana.com/ecosystem/explore?categories=wallet",
      accent: "#19d27c",
      installed: true,
    });
  }

  // Put installed wallets at the top for 1-click connection
  return mapped.sort((a, b) => Number(b.installed) - Number(a.installed));
}

export async function connectSolanaWallet(
  kind: WalletKind,
  onlyIfTrusted = false,
): Promise<{ provider: InjectedSolanaProvider; address: string }> {
  const provider = resolveProvider(kind);
  if (!provider) {
    throw new Error(
      `${kind} extension not detected in this browser. Install ${kind} or pick another detected Solana wallet.`,
    );
  }

  const res = await provider.connect(onlyIfTrusted ? { onlyIfTrusted: true } : undefined);
  const pubkey =
    (res && typeof res === "object" && "publicKey" in res ? res.publicKey : null) ??
    provider.publicKey;
  const address = pubkey?.toString?.() ?? "";
  if (!address) {
    throw new Error("Wallet connected without returning a Solana public key.");
  }

  try {
    localStorage.setItem(WALLET_STORAGE_KEY, kind);
  } catch {
    // ignore private-mode storage quotas
  }

  return { provider, address };
}

export function clearSavedWalletSession(): void {
  try {
    localStorage.removeItem(WALLET_STORAGE_KEY);
  } catch {
    // ignore
  }
}

export function formatSolanaTxError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err ?? "Transaction failed");
  if (/user rejected|declined|cancelled|canceled/i.test(raw)) {
    return "Transaction signature cancelled in wallet.";
  }
  if (/insufficient lamports|Attempt to debit an account but found no record of a prior credit/i.test(raw)) {
    return "Your wallet needs Devnet SOL for network gas (~0.01 SOL). Claim free Devnet SOL at faucet.solana.com.";
  }
  if (/SupplyCapExpired|0x178b/i.test(raw)) {
    return "Vault 24h CoinGecko depth cap needed a fresh heartbeat — click 'Refresh Cap' or retry now.";
  }
  if (/SupplyCapExceeded|0x178c/i.test(raw)) {
    return "Order exceeds this vault's CoinGecko 2% pool-depth safety cap. Try a smaller share size.";
  }
  if (/MintPaused|0x1789/i.test(raw)) {
    return "New mints are temporarily paused by the Emergency Guardian. Redemptions remain 100% open.";
  }
  if (/Blockhash not found|block height exceeded/i.test(raw)) {
    return "Transaction blockhash expired while waiting for signature. Please try again.";
  }
  return raw.length > 190 ? `${raw.slice(0, 187)}…` : raw;
}
