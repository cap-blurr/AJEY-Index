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

const BASE58_PUBKEY_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

export function extractSwitchedAccountAddress(
  arg: unknown,
  _providerPublicKey?: { toString(): string } | null,
): { kind: "switched"; address: string } | { kind: "needs_reconnect" } {
  void _providerPublicKey;
  if (arg === null || arg === undefined) {
    // Phantom passes null when switching to a different account before updating publicKey;
    // falling back to providerPublicKey here reads the stale previous wallet!
    return { kind: "needs_reconnect" };
  }
  if (typeof arg === "string") {
    const trimmed = arg.trim();
    return BASE58_PUBKEY_RE.test(trimmed)
      ? { kind: "switched", address: trimmed }
      : { kind: "needs_reconnect" };
  }
  if (typeof arg === "object") {
    const maybeWrapped = (arg as { publicKey?: { toString?: () => string } | string }).publicKey;
    if (typeof maybeWrapped === "string" && BASE58_PUBKEY_RE.test(maybeWrapped.trim())) {
      return { kind: "switched", address: maybeWrapped.trim() };
    }
    if (
      maybeWrapped &&
      typeof maybeWrapped === "object" &&
      typeof maybeWrapped.toString === "function"
    ) {
      const str = maybeWrapped.toString().trim();
      if (BASE58_PUBKEY_RE.test(str)) {
        return { kind: "switched", address: str };
      }
    }
    if ("toString" in arg && typeof (arg as { toString?: () => string }).toString === "function") {
      const str = (arg as { toString(): string }).toString().trim();
      if (BASE58_PUBKEY_RE.test(str)) {
        return { kind: "switched", address: str };
      }
    }
  }
  return { kind: "needs_reconnect" };
}

export function resolveAllProvidersForKind(kind: WalletKind): InjectedSolanaProvider[] {
  if (typeof window === "undefined") return [];
  const w = window as GlobalWalletWindow;
  const out: InjectedSolanaProvider[] = [];
  const pushUnique = (p?: InjectedSolanaProvider | null) => {
    if (p && !out.includes(p)) out.push(p);
  };
  pushUnique(resolveProvider(kind));
  if (kind === "Phantom" || kind === "Injected") {
    pushUnique(w.phantom?.solana);
    if (w.solana?.isPhantom || kind === "Injected") pushUnique(w.solana);
  } else if (kind === "Solflare") {
    pushUnique(w.solflare);
    if (w.solana?.isSolflare) pushUnique(w.solana);
  } else if (kind === "Backpack") {
    pushUnique(w.backpack?.solana);
    if (w.solana?.isBackpack) pushUnique(w.solana);
  } else if (kind === "OKX") {
    pushUnique(w.okxwallet?.solana);
  }
  return out;
}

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
  if (/Unauthorized|0x1770|"Custom"\s*:\s*6000\b/i.test(raw)) {
    return "Connected wallet is not authorized for this governance role. Switch to the required Admin or Guardian wallet.";
  }
  if (/MintPaused|0x1783|"Custom"\s*:\s*6019\b/i.test(raw)) {
    return "New mints and SOL Zaps are temporarily paused by the Emergency Guardian. Unconditional Burn & Claim exits remain 100% open.";
  }
  if (/BasketRedeemOnly|0x1784|"Custom"\s*:\s*6020\b/i.test(raw)) {
    return "This vault is in redeem-only mode. Existing holders can still burn and claim 100% of underlying tokens.";
  }
  if (/SupplyCapExpired|0x1785|"Custom"\s*:\s*6021\b/i.test(raw)) {
    return "Vault 24h CoinGecko depth cap needed a fresh heartbeat — click 'Refresh 24h Cap' or retry now.";
  }
  if (/SupplyCapExceeded|0x1786|"Custom"\s*:\s*6022\b/i.test(raw)) {
    return "Order exceeds this vault's CoinGecko 2% pool-depth safety cap. Try a smaller share size or click 'Refresh 24h Cap'.";
  }
  if (/BelowMinimumShares|0x1787|"Custom"\s*:\s*6023\b/i.test(raw)) {
    return "Minimum mint, SOL Zap, or burn size is 1.0 whole share.";
  }
  if (/UnitsNonceMismatch|0x1788|"Custom"\s*:\s*6024\b/i.test(raw)) {
    return "Vault recipe updated while signing. Click Refresh Chain and retry.";
  }
  if (/SlippageExceeded|0x178a|"Custom"\s*:\s*6026\b/i.test(raw)) {
    return "Constituent amount shifted beyond slippage tolerance. Please retry.";
  }
  if (/RoleSeparationViolation|0x179d|"Custom"\s*:\s*6045\b/i.test(raw)) {
    return "All 5 protocol role keys (Admin, Guardian, Keeper, Treasury, Host Fee) must be distinct addresses.";
  }
  if (/NoPendingAdminTransfer|0x179e|"Custom"\s*:\s*6046\b/i.test(raw)) {
    return "Connected wallet does not match an active pending 2-step admin transfer.";
  }
  if (/MathOverflow|0x179f|"Custom"\s*:\s*6047\b/i.test(raw)) {
    return "Transaction exceeded checked integer math bounds.";
  }
  if (/insufficient funds|0x1\b/i.test(raw)) {
    return "Insufficient token balance in wallet for this transaction. Check your available share or constituent balance.";
  }
  if (/Blockhash not found|block height exceeded/i.test(raw)) {
    return "Transaction blockhash expired while waiting for signature. Please try again.";
  }
  return raw.length > 190 ? `${raw.slice(0, 187)}…` : raw;
}
