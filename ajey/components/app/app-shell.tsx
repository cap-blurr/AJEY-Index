"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  ArrowRight,
  Check,
  Clock,
  Copy,
  ExternalLink,
  Eye,
  LogOut,
  ShieldCheck,
  Wallet,
  X,
} from "lucide-react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import VhsStrip from "@/components/app/vhs-strip";
import { Chrome, Neon } from "@/components/landing/ui";
import {
  BASKET_STORAGE_KEY,
  DEFAULT_BASKET_DRAFT,
  MAX_BASKET_CONSTITUENTS,
  type BasketDraft,
  type BasketDraftItem,
} from "@/components/lab/basket-state";
import type { LeaderboardBasket } from "@/components/lab/leaderboards";
import type { RiskVerdict } from "@/lib/coingecko/risk-engine";
import type { TokenStandard } from "@/lib/coingecko/solana-mints";
import {
  validatePositions,
  type Position,
} from "@/lib/index-engine";
import {
  initialLending,
  parseLending,
  type LendingState,
} from "@/lib/lending-engine";
import {
  buildWalletScopedStorageKey,
  loadWalletActivity,
  makeBrowserRpcConnection,
  type SignableTx,
  type WalletActivityEntry,
} from "@/lib/solana/tx-executor";
import {
  WALLET_STORAGE_KEY,
  clearSavedWalletSession,
  connectSolanaWallet,
  discoverWalletOptions,
  extractSwitchedAccountAddress,
  resolveAllProvidersForKind,
  type InjectedSolanaProvider,
  type WalletKind,
  type WalletOption,
} from "@/lib/solana/wallet-connector";
import type { StarterIndexPack } from "@/lib/starter-indexes";
import { PublicKey } from "@solana/web3.js";

const PRIMARY_NAV = [
  { href: "/app/discover", label: "Discover", match: "/app/discover" },
  { href: "/app/create", label: "Create", match: "/app/create" },
  { href: "/app/vaults", label: "Vaults", match: "/app/vaults" },
  { href: "/app/leaderboards", label: "Leaderboards", match: "/app/leaderboards" },
  { href: "/app/dashboard", label: "Dashboard", match: "/app/dashboard" },
] as const;

type AppShellContextValue = {
  address: string;
  solBalance: number | null;
  xray: boolean;
  setXray: (next: boolean | ((prev: boolean) => boolean)) => void;
  openWalletModal: () => void;
  signTransaction: <T extends SignableTx>(tx: T) => Promise<T>;
  basketDraft: BasketDraft;
  setBasketDraft: React.Dispatch<React.SetStateAction<BasketDraft>>;
  toggleDraftToken: (item: BasketDraftItem) => void;
  bunchDraftTokens: (
    meta: { name: string; ticker: string; metaTag: string },
    items: BasketDraftItem[],
  ) => void;
  loadCult20IntoTray: (openComposerAfter?: boolean) => Promise<void>;
  loadStarterPackIntoTray: (
    pack: StarterIndexPack,
    openComposerAfter?: boolean,
  ) => Promise<void>;
  remixLeaderboardVault: (b: LeaderboardBasket) => void;
  clearDraft: () => void;
  loadingCult20: boolean;
  notify: (msg: string) => void;
  activity: WalletActivityEntry[];
  refreshSolBalance: () => Promise<void>;
  positions: Position[];
  setPositions: React.Dispatch<React.SetStateAction<Position[]>>;
  lending: LendingState;
  setLending: React.Dispatch<React.SetStateAction<LendingState>>;
};

const AppShellContext = createContext<AppShellContextValue | null>(null);

export function useAppShell(): AppShellContextValue {
  const ctx = useContext(AppShellContext);
  if (!ctx) throw new Error("useAppShell must be used inside AppShellProvider.");
  return ctx;
}

function Logo() {
  return (
    <span className="logo" data-logo>
      <Chrome className="logo-aj">AJEY</Chrome>
      <Neon className="logo-mk">Markets</Neon>
    </span>
  );
}

function channelForPath(pathname: string): string {
  if (pathname.startsWith("/zap")) return "INSTANT SOL ZAP";
  if (pathname.startsWith("/app/create")) return "CREATE INDEX";
  if (pathname.startsWith("/app/vaults")) return "VAULTS & TRADE";
  if (pathname.startsWith("/app/leaderboards")) return "LEADERBOARDS";
  if (pathname.startsWith("/app/dashboard")) return "MY DASHBOARD";
  return "DISCOVER & METAS";
}

function loadScopedDraft(wallet: string): BasketDraft {
  if (typeof window === "undefined") return DEFAULT_BASKET_DRAFT;
  try {
    const key = buildWalletScopedStorageKey(BASKET_STORAGE_KEY, wallet);
    const saved = JSON.parse(localStorage.getItem(key) || "null");
    if (saved && Array.isArray(saved.items)) {
      return { ...DEFAULT_BASKET_DRAFT, ...saved };
    }
  } catch {
    // ignore corrupt draft
  }
  return DEFAULT_BASKET_DRAFT;
}

function loadScopedPositions(wallet: string): Position[] {
  if (typeof window === "undefined") return [];
  try {
    const key = buildWalletScopedStorageKey("ajey-paper-v2", wallet);
    return validatePositions(JSON.parse(localStorage.getItem(key) || "[]"));
  } catch {
    return [];
  }
}

function loadScopedLending(wallet: string): LendingState {
  if (typeof window === "undefined") return initialLending;
  try {
    const key = buildWalletScopedStorageKey("ajey-lending-v2", wallet);
    return parseLending(JSON.parse(localStorage.getItem(key) || "null"));
  } catch {
    return initialLending;
  }
}

export function AppShellProvider({ children }: { children: ReactNode }) {
  const pathname = usePathname() ?? "/app/discover";
  const router = useRouter();

  const providerRef = useRef<InjectedSolanaProvider | undefined>(undefined);
  const walletKindRef = useRef<WalletKind | null>(null);
  const addressRef = useRef("");
  const connectingRef = useRef(false);
  const signingInFlightRef = useRef(false);
  const syncInFlightRef = useRef(false);
  const [address, setAddress] = useState("");
  const [needsSwitchAuthKind, setNeedsSwitchAuthKind] = useState<WalletKind | null>(null);
  const [solBalance, setSolBalance] = useState<number | null>(null);
  const [walletOptions, setWalletOptions] = useState<WalletOption[]>([]);
  const [walletModal, setWalletModal] = useState(false);
  const [walletError, setWalletError] = useState("");
  const [connecting, setConnecting] = useState(false);
  const [copiedAddr, setCopiedAddr] = useState(false);

  const [xray, setXray] = useState(false);
  const [toast, setToast] = useState("");
  const [loadingCult20, setLoadingCult20] = useState(false);
  const [hydratedScope, setHydratedScope] = useState<string | null>(null);

  const [basketDraft, setBasketDraft] = useState<BasketDraft>(DEFAULT_BASKET_DRAFT);
  const [positions, setPositions] = useState<Position[]>([]);
  const [lending, setLending] = useState<LendingState>(initialLending);
  const [activity, setActivity] = useState<WalletActivityEntry[]>([]);

  const notify = useCallback((msg: string) => {
    setToast(msg);
  }, []);

  const refreshSolBalance = useCallback(async () => {
    if (!address) {
      setSolBalance(null);
      return;
    }
    try {
      const conn = makeBrowserRpcConnection();
      const bal = await conn.getBalance(new PublicKey(address), "confirmed");
      setSolBalance(bal / 1e9);
    } catch {
      // non-fatal
    }
  }, [address]);

  useEffect(() => {
    addressRef.current = address;
  }, [address]);

  const applyWalletSwitch = useCallback((nextAddr: string, nextProvider?: InjectedSolanaProvider) => {
    if (nextProvider) providerRef.current = nextProvider;
    setNeedsSwitchAuthKind(null);
    if (nextAddr && nextAddr !== addressRef.current) {
      const hadPrev = Boolean(addressRef.current);
      addressRef.current = nextAddr;
      setAddress(nextAddr);
      if (hadPrev) {
        setToast(
          `Switched wallet to ${nextAddr.slice(0, 4)}…${nextAddr.slice(-4)}.`,
        );
      }
    }
  }, []);

  // Discover wallets & silently restore trusted session on initial mount
  useEffect(() => {
    const t = setTimeout(() => {
      setWalletOptions(discoverWalletOptions());
    }, 0);
    try {
      const savedKind = localStorage.getItem(WALLET_STORAGE_KEY) as WalletKind | null;
      if (savedKind) {
        walletKindRef.current = savedKind;
        void connectSolanaWallet(savedKind, true)
          .then(({ provider: p, address: addr }) => {
            providerRef.current = p;
            addressRef.current = addr;
            setAddress(addr);
          })
          .catch(() => {
            // Silently ignore if wallet requires manual unlock
          });
      }
    } catch {
      // ignore storage errors
    }
    return () => clearTimeout(t);
  }, []);

  // Strict per-wallet state isolation: whenever connected wallet changes (including Phantom accountChanged),
  // swap draft, paper portfolio, lending, and recent Devnet activity to THAT wallet's isolated namespace.
  useEffect(() => {
    const scope = address || "guest";
    const t = setTimeout(() => {
      setBasketDraft(loadScopedDraft(address));
      setPositions(loadScopedPositions(address));
      setLending(loadScopedLending(address));
      setActivity(loadWalletActivity(address));
      setHydratedScope(scope);
      void refreshSolBalance();
    }, 0);
    return () => clearTimeout(t);
  }, [address, refreshSolBalance]);

  // Listen for in-app recorded tx activity updates
  useEffect(() => {
    const onUpdate = () => {
      setActivity(loadWalletActivity(address));
      void refreshSolBalance();
    };
    window.addEventListener("ajey:activity-updated", onUpdate);
    return () => window.removeEventListener("ajey:activity-updated", onUpdate);
  }, [address, refreshSolBalance]);

  // Persist wallet-scoped draft cleanly without bleeding across accounts
  useEffect(() => {
    const scope = address || "guest";
    if (hydratedScope !== scope) return;
    try {
      localStorage.setItem(
        buildWalletScopedStorageKey(BASKET_STORAGE_KEY, address),
        JSON.stringify(basketDraft),
      );
    } catch {
      // ignore storage quota errors
    }
  }, [basketDraft, address, hydratedScope]);

  useEffect(() => {
    const scope = address || "guest";
    if (hydratedScope !== scope) return;
    try {
      localStorage.setItem(
        buildWalletScopedStorageKey("ajey-paper-v2", address),
        JSON.stringify(positions),
      );
    } catch {
      // ignore
    }
  }, [positions, address, hydratedScope]);

  useEffect(() => {
    const scope = address || "guest";
    if (hydratedScope !== scope) return;
    try {
      localStorage.setItem(
        buildWalletScopedStorageKey("ajey-lending-v2", address),
        JSON.stringify(lending),
      );
    } catch {
      // ignore
    }
  }, [lending, address, hydratedScope]);

  // Toast auto-dismiss
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(""), 5500);
    return () => clearTimeout(t);
  }, [toast]);

  // Listen for Phantom / wallet extension account switches, focus returns, and live pubkey mutations
  useEffect(() => {
    const getSavedKind = (): WalletKind | null => {
      if (walletKindRef.current) return walletKindRef.current;
      try {
        return (localStorage.getItem(WALLET_STORAGE_KEY) as WalletKind | null) ?? null;
      } catch {
        return null;
      }
    };

    const syncActiveWallet = async (forceTrustedConnect: boolean) => {
      if (
        connectingRef.current ||
        signingInFlightRef.current ||
        syncInFlightRef.current
      ) {
        return;
      }
      const kind = getSavedKind();
      if (!kind) return;
      const providers = resolveAllProvidersForKind(kind);
      if (providerRef.current && !providers.includes(providerRef.current)) {
        providers.unshift(providerRef.current);
      }
      if (providers.length === 0) return;

      // Fast non-async check first: did any underlying provider's publicKey already mutate?
      for (const cand of providers) {
        const liveKey = cand.publicKey?.toString?.()?.trim() ?? "";
        if (liveKey && liveKey !== addressRef.current) {
          applyWalletSwitch(liveKey, cand);
          return;
        }
      }

      if (!forceTrustedConnect) return;

      syncInFlightRef.current = true;
      try {
        for (const cand of providers) {
          try {
            const res = await cand.connect({ onlyIfTrusted: true });
            const trustedKey =
              (res && typeof res === "object" && "publicKey" in res
                ? res.publicKey?.toString?.()
                : null) ??
              cand.publicKey?.toString?.() ??
              "";
            const clean = trustedKey.trim();
            if (clean) {
              applyWalletSwitch(clean, cand);
              return;
            }
          } catch {
            // Try next candidate provider; if all reject, newly selected wallet account isn't trusted yet
          }
        }
        // If we previously had an active address and trusted reconnect now rejects on all providers,
        // the user switched in Phantom to an account that has not yet authorized this site.
        if (addressRef.current) {
          addressRef.current = "";
          setAddress("");
          setNeedsSwitchAuthKind(kind);
          setToast(
            `Wallet switched in ${kind} — click "Authorize ${kind}" in the header to link this account.`,
          );
        }
      } finally {
        syncInFlightRef.current = false;
      }
    };

    const kind = getSavedKind() ?? "Phantom";
    const providers = resolveAllProvidersForKind(kind);
    if (providerRef.current && !providers.includes(providerRef.current)) {
      providers.unshift(providerRef.current);
    }

    const handleAccountChanged = (arg?: unknown) => {
      if (!getSavedKind() && !addressRef.current) return;
      const parsed = extractSwitchedAccountAddress(arg, providerRef.current?.publicKey);
      if (parsed.kind === "switched") {
        applyWalletSwitch(parsed.address);
        return;
      }
      void syncActiveWallet(true);
    };

    const handleDisconnect = () => {
      if (signingInFlightRef.current || connectingRef.current) return;
      addressRef.current = "";
      setAddress("");
      setNeedsSwitchAuthKind(null);
      walletKindRef.current = null;
      clearSavedWalletSession();
    };

    for (const p of providers) {
      p.on?.("accountChanged", handleAccountChanged);
      p.on?.("disconnect", handleDisconnect);
    }

    const onWindowFocus = () => {
      void syncActiveWallet(true);
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        void syncActiveWallet(true);
      }
    };
    window.addEventListener("focus", onWindowFocus);
    document.addEventListener("visibilitychange", onVisibilityChange);

    const pollId = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void syncActiveWallet(false);
      }
    }, 1200);

    return () => {
      for (const p of providers) {
        p.removeListener?.("accountChanged", handleAccountChanged);
        p.removeListener?.("disconnect", handleDisconnect);
        p.off?.("accountChanged", handleAccountChanged);
        p.off?.("disconnect", handleDisconnect);
      }
      window.removeEventListener("focus", onWindowFocus);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.clearInterval(pollId);
    };
  }, [address, applyWalletSwitch]);

  const openWalletModal = useCallback(() => {
    setWalletOptions(discoverWalletOptions());
    setWalletError("");
    setWalletModal(true);
  }, []);

  const connect = useCallback(async (kind: WalletKind) => {
    setWalletError("");
    setConnecting(true);
    connectingRef.current = true;
    try {
      const { provider: p, address: connectedAddr } = await connectSolanaWallet(kind, false);
      providerRef.current = p;
      walletKindRef.current = kind;
      addressRef.current = connectedAddr;
      setNeedsSwitchAuthKind(null);
      setAddress(connectedAddr);
      setWalletModal(false);
      setToast(
        `${kind} connected (${connectedAddr.slice(0, 4)}…${connectedAddr.slice(-4)}).`,
      );
    } catch (err) {
      setWalletError(
        err instanceof Error
          ? err.message
          : "Connection was declined or interrupted. Please try again.",
      );
    } finally {
      connectingRef.current = false;
      setConnecting(false);
    }
  }, []);

  const signTransaction = useCallback(async <T extends SignableTx>(tx: T): Promise<T> => {
    if (!providerRef.current?.signTransaction) {
      throw new Error("Connect a Solana wallet that supports transaction signing first.");
    }
    signingInFlightRef.current = true;
    try {
      return await providerRef.current.signTransaction(tx);
    } finally {
      signingInFlightRef.current = false;
    }
  }, []);

  const loadCult20IntoTray = useCallback(
    async (openComposerAfter = false) => {
      setLoadingCult20(true);
      try {
        const res = await fetch("/api/cg/cult20-audit");
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || "Unable to load CULT20 recipe.");
        const items: BasketDraftItem[] = (json.constituents ?? []).map(
          (c: Record<string, unknown>) => ({
            mint: String(c.mint),
            symbol: String(c.symbol),
            name: String(c.name),
            imageUrl: typeof c.imageUrl === "string" ? c.imageUrl : null,
            standard: (c.standard as TokenStandard) ?? "spl",
            decimals: typeof c.decimals === "number" ? c.decimals : 6,
            priceUsd: Number(c.livePriceUsd ?? c.referencePrice ?? 0),
            priceChange24hPct:
              c.priceChange24hPct != null && Number.isFinite(Number(c.priceChange24hPct))
                ? Number(c.priceChange24hPct)
                : null,
            marketCapUsd: Number(c.marketCapUsd ?? 1),
            liquidityUsd: Number(c.liquidityUsd ?? 25_000),
            volume24hUsd: Number(c.volume24hUsd ?? 0),
            primaryPoolAddress:
              typeof c.primaryPoolAddress === "string" ? c.primaryPoolAddress : undefined,
            gtScore: c.gtScore != null ? Number(c.gtScore) : null,
            lpAdjustedTop10Pct:
              c.lpAdjustedTop10Pct != null ? Number(c.lpAdjustedTop10Pct) : null,
            verdict:
              ((c.risk as { verdict?: RiskVerdict } | undefined)?.verdict ?? "ADMIT"),
          }),
        );
        setBasketDraft({
          name: "The Culture 20",
          ticker: "CULT20",
          metaTag: "cult20",
          rule: "sqrt_mcap_capped",
          maxCapPct: 10,
          sleeveAsset: "GLDx",
          sleevePct: 0,
          mintFeeBps: 10,
          streamingFeeBps: 200,
          items,
        });
        setToast("Loaded all 20 CULT20 constituents with live Solana & CoinGecko checks.");
        if (openComposerAfter) router.push("/app/create");
      } catch (e) {
        setToast(e instanceof Error ? e.message : "Could not load CULT20.");
      } finally {
        setLoadingCult20(false);
      }
    },
    [router],
  );

  const loadStarterPackIntoTray = useCallback(
    async (pack: StarterIndexPack, openComposerAfter = true) => {
      setLoadingCult20(true);
      try {
        const res = await fetch("/api/cg/cult20-audit");
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || "Unable to load live meme data.");
        const allConstituents: Array<Record<string, unknown>> = json.constituents ?? [];
        const wanted = new Set(pack.symbols.map((s) => s.toUpperCase()));
        const matched = allConstituents.filter((c) =>
          wanted.has(String(c.symbol).toUpperCase()),
        );
        const items: BasketDraftItem[] = matched.map((c) => ({
          mint: String(c.mint),
          symbol: String(c.symbol),
          name: String(c.name),
          imageUrl: typeof c.imageUrl === "string" ? c.imageUrl : null,
          standard: (c.standard as TokenStandard) ?? "spl",
          decimals: typeof c.decimals === "number" ? c.decimals : 6,
          priceUsd: Number(c.livePriceUsd ?? c.referencePrice ?? 0),
          priceChange24hPct:
            c.priceChange24hPct != null && Number.isFinite(Number(c.priceChange24hPct))
              ? Number(c.priceChange24hPct)
              : null,
          marketCapUsd: Number(c.marketCapUsd ?? 1),
          liquidityUsd: Number(c.liquidityUsd ?? 25_000),
          volume24hUsd: Number(c.volume24hUsd ?? 0),
          primaryPoolAddress:
            typeof c.primaryPoolAddress === "string" ? c.primaryPoolAddress : undefined,
          gtScore: c.gtScore != null ? Number(c.gtScore) : null,
          lpAdjustedTop10Pct:
            c.lpAdjustedTop10Pct != null ? Number(c.lpAdjustedTop10Pct) : null,
          verdict:
            ((c.risk as { verdict?: RiskVerdict } | undefined)?.verdict ?? "ADMIT"),
        }));
        setBasketDraft({
          name: `${pack.name} Remix`,
          ticker: `${pack.symbol.slice(0, 5)}X`,
          metaTag: pack.metaTag,
          rule: pack.rule,
          maxCapPct: pack.maxCapPct,
          sleeveAsset: "GLDx",
          sleevePct: 0,
          mintFeeBps: pack.mintFeeBps,
          streamingFeeBps: pack.streamingFeeBps,
          items,
        });
        setToast(`Loaded ${items.length} memes from ${pack.name} — customize and launch.`);
        if (openComposerAfter) router.push("/app/create");
      } catch (e) {
        setToast(e instanceof Error ? e.message : "Could not load starter pack.");
      } finally {
        setLoadingCult20(false);
      }
    },
    [router],
  );

  const remixLeaderboardVault = useCallback(
    (b: LeaderboardBasket) => {
      const items: BasketDraftItem[] = b.constituents.map((c) => ({
        mint: c.mainnetMint ?? c.mint,
        symbol: c.symbol,
        name: c.name,
        imageUrl: c.imageUrl,
        standard: c.isToken2022 ? "token-2022" : "spl",
        decimals: c.decimals,
        priceUsd: c.priceUsd,
        marketCapUsd: Math.max(1, c.liquidityUsd * 4),
        liquidityUsd: c.liquidityUsd,
        volume24hUsd: 0,
        gtScore: 80,
        lpAdjustedTop10Pct: 22,
        verdict: "ADMIT",
      }));
      setBasketDraft({
        name: `${b.name.slice(0, 25)} Remix`,
        ticker: `${b.symbol.slice(0, 5)}X`,
        metaTag: b.metaTag,
        rule: "sqrt_mcap_capped",
        maxCapPct: 15,
        sleeveAsset: "GLDx",
        sleevePct: 0,
        mintFeeBps: b.mintFeeBps || 30,
        streamingFeeBps: b.streamingFeeBps || 200,
        items,
      });
      setToast(`Remixed ${b.name} ($${b.symbol}) into Create Index.`);
      router.push("/app/create");
    },
    [router],
  );

  const toggleDraftToken = useCallback((item: BasketDraftItem) => {
    setBasketDraft((prev) => {
      const exists = prev.items.some((x) => x.mint === item.mint);
      if (exists) {
        return { ...prev, items: prev.items.filter((x) => x.mint !== item.mint) };
      }
      if (prev.items.length >= MAX_BASKET_CONSTITUENTS) return prev;
      return { ...prev, items: [...prev.items, item] };
    });
  }, []);

  const bunchDraftTokens = useCallback(
    (
      meta: { name: string; ticker: string; metaTag: string },
      items: BasketDraftItem[],
    ) => {
      setBasketDraft((prev) => ({
        ...prev,
        name: meta.name,
        ticker: meta.ticker,
        metaTag: meta.metaTag,
        items: items.slice(0, MAX_BASKET_CONSTITUENTS),
      }));
      setToast(`Bunched ${items.length} Solana tokens into ${meta.name}.`);
      router.push("/app/create");
    },
    [router],
  );

  const clearDraft = useCallback(() => {
    setBasketDraft(DEFAULT_BASKET_DRAFT);
  }, []);

  const value = useMemo<AppShellContextValue>(
    () => ({
      address,
      solBalance,
      xray,
      setXray,
      openWalletModal,
      signTransaction,
      basketDraft,
      setBasketDraft,
      toggleDraftToken,
      bunchDraftTokens,
      loadCult20IntoTray,
      loadStarterPackIntoTray,
      remixLeaderboardVault,
      clearDraft,
      loadingCult20,
      notify,
      activity,
      refreshSolBalance,
      positions,
      setPositions,
      lending,
      setLending,
    }),
    [
      address,
      solBalance,
      xray,
      openWalletModal,
      signTransaction,
      basketDraft,
      toggleDraftToken,
      bunchDraftTokens,
      loadCult20IntoTray,
      loadStarterPackIntoTray,
      remixLeaderboardVault,
      clearDraft,
      loadingCult20,
      notify,
      activity,
      refreshSolBalance,
      positions,
      lending,
    ],
  );

  const logoutToLanding = useCallback(async () => {
    try {
      await providerRef.current?.disconnect?.();
    } catch {
      // clear local session regardless
    }
    clearSavedWalletSession();
    addressRef.current = "";
    walletKindRef.current = null;
    setAddress("");
    setNeedsSwitchAuthKind(null);
    setWalletModal(false);
    router.push("/");
  }, [router]);

  return (
    <AppShellContext.Provider value={value}>
      <VhsStrip channel={channelForPath(pathname)} />
      <header className="header app-header">
        <Link className="brand-button" aria-label="AjeyMarkets landing page" href="/">
          <Logo />
        </Link>

        <nav aria-label="Main navigation" className="app-primary-nav">
          {PRIMARY_NAV.map((item) => {
            const active =
              pathname.startsWith(item.match) ||
              (item.match === "/app/vaults" && pathname.startsWith("/zap"));
            return (
              <Link
                key={item.href}
                href={item.href}
                className={active ? "nav-link active" : "nav-link"}
              >
                {item.label}
                {item.href === "/app/create" && basketDraft.items.length > 0 && (
                  <span className="nav-new">{basketDraft.items.length}</span>
                )}
              </Link>
            );
          })}
        </nav>

        <div className="header-right app-header-tools">
          <button
            type="button"
            className={xray ? "xray-toggle active" : "xray-toggle"}
            onClick={() => setXray((x) => !x)}
            aria-pressed={xray}
            title="Show live CoinGecko API endpoints powering each view"
          >
            <Eye size={14} /> <span className="tool-label">API X-Ray</span>
          </button>

          <span className="network" title="Connected cluster: Solana Devnet">
            <i /> <span className="tool-label">Devnet</span>
          </span>

          <button
            type="button"
            className={
              address
                ? "wallet-button connected"
                : needsSwitchAuthKind
                  ? "wallet-button switch-auth"
                  : "wallet-button"
            }
            onClick={() => {
              if (!address && needsSwitchAuthKind) {
                void connect(needsSwitchAuthKind);
              } else {
                openWalletModal();
              }
            }}
          >
            <Wallet size={14} />
            {address ? (
              <>
                <span className="tabular-nums">
                  {address.slice(0, 4)}…{address.slice(-4)}
                </span>
                {solBalance !== null && (
                  <span className="wallet-sol-pill tabular-nums">
                    {solBalance.toFixed(2)} SOL
                  </span>
                )}
              </>
            ) : needsSwitchAuthKind ? (
              <span>Authorize {needsSwitchAuthKind}</span>
            ) : (
              <span>Connect wallet</span>
            )}
          </button>

          <button
            type="button"
            className="logout-landing-btn"
            onClick={() => void logoutToLanding()}
            title={address ? "Disconnect wallet & return to landing page" : "Return to landing page"}
            aria-label={address ? "Logout to landing page" : "Exit to landing page"}
          >
            <LogOut size={14} />
            <span className="tool-label">{address ? "Logout" : "Home"}</span>
          </button>
        </div>
      </header>

      <main className="app-main">
        {children}
        <footer className="app-footer">
          <Logo />
          <p>Less single-coin risk. Still very much memecoins.</p>
          <div>
            <Link href="/">Landing</Link>
            <Link href="/app/vaults">Vaults</Link>
            <Link href="/app/dashboard">Dashboard</Link>
            <Link href="/admin">Protocol Admin</Link>
            <span>
              <i className="live-dot" /> Solana Devnet
            </span>
          </div>
        </footer>
      </main>

      {walletModal && (
        <Dialog
          open
          onOpenChange={(open) => {
            if (!open) setWalletModal(false);
          }}
        >
          <DialogContent className="ajey-dialog" aria-describedby={undefined}>
            <DialogTitle className="sr-only">Solana Wallet and Activity</DialogTitle>
            <span className="modal-symbol">
              <Wallet size={26} />
            </span>
            <h2>{address ? "Connected Solana Wallet" : "Connect a Solana Wallet"}</h2>
            <p className="modal-description">
              {address
                ? "Drafts, positions, and Devnet transaction history are strictly isolated to this address."
                : "Connect Phantom, Solflare, Backpack, or OKX on Solana Devnet."}
            </p>

            {address ? (
              <>
                <div className="wallet-summary-card tabular-nums">
                  <code className="wallet-address">{address}</code>
                  <div className="wallet-balance-row">
                    <span>Devnet Balance</span>
                    <strong>
                      {solBalance !== null ? `${solBalance.toFixed(4)} SOL` : "Loading…"}
                    </strong>
                  </div>
                </div>

                <div className="dual-btn-row" style={{ marginBottom: "12px" }}>
                  <button
                    type="button"
                    className="secondary full"
                    onClick={() => {
                      void navigator.clipboard.writeText(address);
                      setCopiedAddr(true);
                      setTimeout(() => setCopiedAddr(false), 2000);
                    }}
                  >
                    {copiedAddr ? <Check size={15} /> : <Copy size={15} />}
                    {copiedAddr ? "Copied" : "Copy address"}
                  </button>
                  <a
                    className="secondary full"
                    href={`https://explorer.solana.com/address/${address}?cluster=devnet`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    Devnet Explorer <ExternalLink size={15} />
                  </a>
                </div>

                <div className="wallet-activity-box">
                  <div className="wallet-activity-head">
                    <Clock size={14} />
                    <strong>Recent Devnet Transactions</strong>
                    <span>{activity.length}</span>
                  </div>
                  {activity.length === 0 ? (
                    <p className="subtle">
                      Transactions you approve from this wallet appear here with direct Solana Explorer links.
                    </p>
                  ) : (
                    <div className="wallet-activity-list tabular-nums">
                      {activity.slice(0, 6).map((item) => (
                        <a
                          key={item.signature}
                          href={`https://explorer.solana.com/tx/${item.signature}?cluster=devnet`}
                          target="_blank"
                          rel="noreferrer"
                          className="wallet-activity-row"
                        >
                          <span className="wallet-activity-label">
                            {item.label}
                            {item.status === "failed" && (
                              <span className="wallet-activity-failed">FAILED</span>
                            )}
                          </span>
                          <span className="wallet-activity-sig">
                            {item.signature.slice(0, 6)}…{item.signature.slice(-4)}{" "}
                            <ExternalLink size={11} />
                          </span>
                        </a>
                      ))}
                    </div>
                  )}
                </div>

                <div className="dual-btn-row">
                  <button
                    type="button"
                    className="secondary full"
                    onClick={async () => {
                      try {
                        await providerRef.current?.disconnect?.();
                      } catch {
                        // clear local session regardless
                      }
                      clearSavedWalletSession();
                      setAddress("");
                      setWalletModal(false);
                    }}
                  >
                    Disconnect wallet
                  </button>
                  <button
                    type="button"
                    className="secondary full logout-modal-btn"
                    onClick={() => void logoutToLanding()}
                  >
                    <LogOut size={14} /> Logout to Landing
                  </button>
                </div>
              </>
            ) : (
              <div className="wallet-options">
                {walletOptions.map((opt) => (
                  <button
                    key={opt.kind}
                    type="button"
                    disabled={connecting}
                    onClick={() => {
                      if (opt.installed) {
                        void connect(opt.kind);
                      } else {
                        window.open(opt.installUrl, "_blank", "noopener,noreferrer");
                      }
                    }}
                  >
                    <span
                      className="wallet-dot-badge"
                      style={{ background: opt.accent }}
                      aria-hidden="true"
                    >
                      <ShieldCheck size={14} />
                    </span>
                    <span className="wallet-opt-copy">
                      <strong>{opt.label}</strong>
                      <small>{opt.tagline}</small>
                    </span>
                    <span
                      className={
                        opt.installed ? "wallet-status-tag ready" : "wallet-status-tag"
                      }
                    >
                      {opt.installed ? "Detected" : "Install"}
                    </span>
                    <ArrowRight size={16} />
                  </button>
                ))}
              </div>
            )}

            {walletError && (
              <p className="error" role="alert">
                {walletError}
              </p>
            )}
            <p className="subtle">
              {connecting
                ? "Waiting for wallet approval…"
                : "Non-custodial. We never request your recovery phrase."}
            </p>
          </DialogContent>
        </Dialog>
      )}

      {toast && (
        <div className="toast" role="status">
          <Check size={17} />
          <span>{toast}</span>
          <button
            type="button"
            aria-label="Dismiss notification"
            onClick={() => setToast("")}
          >
            <X size={15} />
          </button>
        </div>
      )}
    </AppShellContext.Provider>
  );
}
