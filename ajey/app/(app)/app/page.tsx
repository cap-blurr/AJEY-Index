"use client";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import MarketTerminal from "@/components/market-terminal";
import VhsStrip from "@/components/app/vhs-strip";
import { HostState } from "@/components/app/hosts";
import { Chrome, Neon } from "@/components/landing/ui";
import dynamic from "next/dynamic";
import {
  parseLending,
  type LendingState,
  initialLending,
} from "@/lib/lending-engine";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowUpRight,
  ArrowRight,
  Wallet,
  Search,
  SlidersHorizontal,
  Plus,
  X,
  Layers,
  ExternalLink,
  Check,
  ChevronRight,
  Globe,
  Info,
  RefreshCw,
  Download,
  BookOpen,
  Copy,
  Eye,
  FlaskConical,
  ShieldCheck,
} from "lucide-react";
import {
  indexes,
  compose,
  allocateCents,
  sparkline,
  validatePositions,
  type Index,
  type Position,
  type Holding,
} from "@/lib/index-engine";

// The on-chain desk carries @solana/web3.js and the lending desk its own engine; neither is on screen when the
// terminal opens, so their code arrives the first time the view is chosen instead of with every visit.
const loadingView = (label: string) =>
  function LoadingView() {
    return <div className="market-loading">{label}</div>;
  };
const Onchain = dynamic(() => import("@/components/onchain"), { loading: loadingView("Loading the on-chain desk…") });
const VaultDesk = dynamic(() => import("@/components/lab/vault-desk"), { loading: loadingView("Loading Solana Devnet Vault Desk (v2)…") });
const Lending = dynamic(() => import("@/components/lending"), { loading: loadingView("Loading lending…") });
const DiscoverMetas = dynamic(() => import("@/components/lab/discover-metas"), { loading: loadingView("Loading CoinGecko Meta Radar…") });
const ComposeStudio = dynamic(() => import("@/components/lab/compose-studio"), { loading: loadingView("Loading Create & Backtest studio…") });
const Leaderboards = dynamic(() => import("@/components/lab/leaderboards"), { loading: loadingView("Loading Live Meme Index Leaderboards…") });
const WalletAudit = dynamic(() => import("@/components/lab/wallet-audit"), { loading: loadingView("Loading Solana Wallet Risk Audit…") });
const SecurityAdminConsole = dynamic(() => import("@/components/lab/security-admin"), { loading: loadingView("Loading Distributed Admin & Security Console…") });
import BasketTray from "@/components/lab/basket-tray";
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
  WALLET_STORAGE_KEY,
  clearSavedWalletSession,
  connectSolanaWallet,
  discoverWalletOptions,
  type InjectedSolanaProvider,
  type WalletKind,
  type WalletOption,
} from "@/lib/solana/wallet-connector";
import type { StarterIndexPack } from "@/lib/starter-indexes";

type View =
  | "Discover & Metas"
  | "Create Index"
  | "Vaults & Trade"
  | "Leaderboards"
  | "Audit & Security"
  | "Explore"
  | "Sandbox"
  | "On-chain"
  | "My portfolio"
  | "Compose"
  | "Meteora"
  | "Lend & borrow";

const PRIMARY_VIEWS: View[] = [
  "Discover & Metas",
  "Create Index",
  "Vaults & Trade",
  "Leaderboards",
  "Audit & Security",
];
const PAPER_SANDBOX_VIEWS: Array<{ id: View; label: string }> = [
  { id: "Sandbox", label: "Sample Catalog" },
  { id: "My portfolio", label: "Paper Portfolio" },
  { id: "Compose", label: "Sample Blend" },
  { id: "Lend & borrow", label: "Paper Lending" },
];
type Pool = {
  address: string;
  name: string;
  tvl: number;
  volume: number;
  fee: number;
  tokenX: string;
  tokenY: string;
};
const money = (v: number) =>
  new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 2,
  }).format(v);
const compact = (v: number) =>
  new Intl.NumberFormat("en-US", {
    notation: "compact",
    maximumFractionDigits: 1,
  }).format(v);
function Line({
  seed = 0,
  color = "#a293ff",
  large = false,
}: {
  seed?: number;
  color?: string;
  large?: boolean;
}) {
  const values = sparkline(seed, large ? 90 : 48);
  const min = Math.min(...values) - 3,
    max = Math.max(...values) + 3;
  const d = values
    .map(
      (v, i) =>
        `${(i * 300) / (values.length - 1)},${75 - ((v - min) / (max - min)) * 65}`,
    )
    .join(" ");
  return (
    <svg
      className={large ? "chart large" : "chart"}
      viewBox="0 0 300 85"
      preserveAspectRatio="none"
      aria-label="Illustrative sample performance"
    >
      <defs>
        <linearGradient
          id={`fade-${seed}-${large}`}
          x1="0"
          x2="0"
          y1="0"
          y2="1"
        >
          <stop offset="0" stopColor={color} stopOpacity=".17" />
          <stop offset="1" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path
        d={`M0,85 L${d.replaceAll(" ", " L")} L300,85Z`}
        fill={`url(#fade-${seed}-${large})`}
      />
      <polyline
        points={d}
        fill="none"
        stroke={color}
        strokeWidth="1.6"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}
function Logo() {
  return (
    <span className="logo" data-logo>
      <Chrome className="logo-aj">AJEY</Chrome>
      <Neon className="logo-mk">Markets</Neon>
    </span>
  );
}
function Avatars({ holdings }: { holdings: Holding[] }) {
  return (
    <div className="avatars">
      {holdings.slice(0, 4).map((h) => (
        <span
          key={h.token.id}
          style={{ background: h.token.color }}
          title={h.token.name}
        >
          {h.token.emoji}
        </span>
      ))}
      <span className="more">+{Math.max(0, holdings.length - 4)}</span>
    </div>
  );
}
function Modal({
  children,
  onClose,
  label,
}: {
  children: React.ReactNode;
  onClose: () => void;
  label: string;
}) {
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent className="ajey-dialog" aria-describedby={undefined}>
        <DialogTitle className="sr-only">{label}</DialogTitle>
        {children}
      </DialogContent>
    </Dialog>
  );
}

export default function Home() {
  const [view, setView] = useState<View>("Discover & Metas"),
    [xray, setXray] = useState(false),
    [vaultDesk, setVaultDesk] = useState<"onchain" | "indexes" | "meteora" | "v1">("onchain"),
    [auditTab, setAuditTab] = useState<"security" | "wallet">("security"),
    [focusVaultQuery, setFocusVaultQuery] = useState<string>(""),
    [walletOptions, setWalletOptions] = useState<WalletOption[]>([]),
    [copiedAddr, setCopiedAddr] = useState(false),
    [basketDraft, setBasketDraft] = useState<BasketDraft>(DEFAULT_BASKET_DRAFT),
    [loadingCult20, setLoadingCult20] = useState(false),
    [category, setCategory] = useState("All indexes"),
    [query, setQuery] = useState(""),
    [sort, setSort] = useState("featured"),
    [selected, setSelected] = useState<Index | null>(null),
    [walletModal, setWalletModal] = useState(false),
    [method, setMethod] = useState(false),
    [address, setAddress] = useState(""),
    [walletError, setWalletError] = useState(""),
    [connecting, setConnecting] = useState(false),
    [positions, setPositions] = useState<Position[]>([]),
    [loaded, setLoaded] = useState(false),
    [toast, setToast] = useState(""),
    [amount, setAmount] = useState("100"),
    [orderError, setOrderError] = useState(""),
    [tab, setTab] = useState<"Overview" | "Holdings" | "Methodology">(
      "Overview",
    ),
    [holdingQuery, setHoldingQuery] = useState(""),
    [page, setPage] = useState(1),
    [range, setRange] = useState("1W"),
    [weights, setWeights] = useState([50, 30, 20]),
    [composerName, setComposerName] = useState("My Internet Index"),
    [parts, setParts] = useState(["ajey500", "bluechip", "fresh"]),
    [pools, setPools] = useState<Pool[]>([]),
    [poolState, setPoolState] = useState("idle"),
    [poolError, setPoolError] = useState(""),
    [poolPage, setPoolPage] = useState(1),
    [poolTotal, setPoolTotal] = useState(0),
    [poolTime, setPoolTime] = useState("");
  const [lending, setLending] = useState<LendingState>(initialLending);
  useEffect(() => {
    try {
      setLending(
        parseLending(
          JSON.parse(localStorage.getItem("ajey-lending-v1") || "null"),
        ),
      );
    } catch {}
  }, []);
  const provider = useRef<InjectedSolanaProvider | undefined>(undefined);
  useEffect(() => {
    try {
      setPositions(
        validatePositions(
          JSON.parse(localStorage.getItem("ajey-paper-v1") || "[]"),
        ),
      );
    } catch {
      setToast("Saved simulation could not be read. Start a new position.");
    }
    setLoaded(true);
    try {
      const savedDraft = JSON.parse(localStorage.getItem(BASKET_STORAGE_KEY) || "null");
      if (savedDraft && Array.isArray(savedDraft.items)) {
        setBasketDraft({ ...DEFAULT_BASKET_DRAFT, ...savedDraft });
      }
    } catch {}

    // Support shareable ?vault=<symbol|id|pda> deep-links from X / Telegram / Blinks
    try {
      const sp = new URLSearchParams(window.location.search);
      const sharedVault = sp.get("vault")?.trim();
      if (sharedVault) {
        setFocusVaultQuery(sharedVault);
        setVaultDesk("onchain");
        setView("Vaults & Trade");
      }
    } catch {}

    // Discover installed wallets & silently restore trusted wallet session on reload
    setWalletOptions(discoverWalletOptions());
    try {
      const savedKind = localStorage.getItem(WALLET_STORAGE_KEY) as WalletKind | null;
      if (savedKind) {
        void connectSolanaWallet(savedKind, true)
          .then(({ provider: p, address: addr }) => {
            provider.current = p;
            setAddress(addr);
          })
          .catch(() => {
            // Silently ignore if wallet requires manual unlock
          });
      }
    } catch {}
  }, []);
  useEffect(() => {
    if (!loaded) return;
    try {
      localStorage.setItem(BASKET_STORAGE_KEY, JSON.stringify(basketDraft));
    } catch {}
  }, [basketDraft, loaded]);
  useEffect(() => {
    if (!loaded) return;
    try {
      localStorage.setItem("ajey-paper-v1", JSON.stringify(positions));
    } catch {
      setToast(
        "Browser storage is full or unavailable. This session’s positions will not persist.",
      );
    }
  }, [positions, loaded]);
  useEffect(() => {
    if (toast) {
      const t = setTimeout(() => setToast(""), 5000);
      return () => clearTimeout(t);
    }
  }, [toast]);
  useEffect(() => {
    const p = provider.current;
    if (!p) return;
    const handleAccountChanged = (arg?: unknown) => {
      const nextKey =
        arg && typeof arg === "object" && "toString" in arg
          ? (arg as { toString(): string }).toString()
          : (p.publicKey?.toString?.() ?? "");
      setAddress(nextKey);
      if (!nextKey) clearSavedWalletSession();
    };
    const handleDisconnect = () => {
      setAddress("");
      clearSavedWalletSession();
    };
    p.on?.("accountChanged", handleAccountChanged);
    p.on?.("disconnect", handleDisconnect);
    return () => {
      p.removeListener?.("accountChanged", handleAccountChanged);
      p.removeListener?.("disconnect", handleDisconnect);
      p.off?.("accountChanged", handleAccountChanged);
      p.off?.("disconnect", handleDisconnect);
    };
  }, [address]);
  const filtered = useMemo(
    () =>
      indexes
        .filter(
          (i) =>
            (category === "All indexes" || i.category === category) &&
            (i.name + " " + i.ticker)
              .toLowerCase()
              .includes(query.toLowerCase()),
        )
        .sort((a, b) =>
          sort === "count"
            ? b.count - a.count
            : sort === "performance"
              ? b.change - a.change
              : 0,
        ),
    [category, query, sort],
  );
  const composition = useMemo(() => {
    try {
      return compose(
        parts.map((id, i) => ({
          holdings: indexes.find((x) => x.id === id)!.holdings,
          weight: weights[i] / 100,
        })),
      );
    } catch {
      return [];
    }
  }, [parts, weights]);
  const custom: Index = {
    id: "custom",
    name: composerName.trim() || "My Internet Index",
    ticker: "CUSTOM",
    description: "Your corner of the internet, in one basket.",
    category: "Composed",
    color: "#82dedc",
    icon: "◉",
    count: composition.length,
    change: 0,
    risk: "Very high",
    rule:
      parts
        .map(
          (p, i) => `${weights[i]}% ${indexes.find((x) => x.id === p)!.name}`,
        )
        .join(" + ") + ". Overlapping tokens are merged by weighted exposure.",
    holdings: composition,
  };
  function open(i: Index) {
    setSelected(i);
    setTab("Overview");
    setAmount("100");
    setOrderError("");
    setHoldingQuery("");
    setPage(1);
  }
  async function connect(kind: WalletKind) {
    setWalletError("");
    setConnecting(true);
    try {
      const { provider: p, address: connectedAddr } = await connectSolanaWallet(kind, false);
      provider.current = p;
      setAddress(connectedAddr);
      setWalletModal(false);
      setToast(
        `${kind} connected (${connectedAddr.slice(0, 4)}…${connectedAddr.slice(-4)}). Devnet transactions require explicit approval.`,
      );
    } catch (err) {
      setWalletError(
        err instanceof Error
          ? err.message
          : "Connection was declined or interrupted. You can try again.",
      );
    } finally {
      setConnecting(false);
    }
  }
  function simulate() {
    if (!selected) return;
    try {
      if (!/^\d+(\.\d{1,2})?$/.test(amount))
        throw new Error("Use a dollar amount with up to two decimal places.");
      const cents = Math.round(Number(amount) * 100);
      allocateCents(cents, selected.holdings);
      setPositions((p) => [
        ...p,
        {
          id: crypto.randomUUID(),
          indexId: selected.id,
          name: selected.name,
          amount: cents,
          date: new Date().toISOString(),
          holdings: selected.holdings,
        },
      ]);
      setSelected(null);
      setView("My portfolio");
      setToast("Simulation added. No funds moved.");
    } catch (e) {
      setOrderError((e as Error).message);
    }
  }
  async function fetchPools(p = poolPage) {
    setPoolState("loading");
    setPoolError("");
    try {
      const res = await fetch(`/api/pools?page=${p}`);
      const data = (await res.json()) as {
        error?: string;
        pools: Pool[];
        total: number;
        fetchedAt: string;
      };
      if (!res.ok)
        throw new Error(data.error || "Meteora is temporarily unavailable.");
      setPools(data.pools);
      setPoolTotal(data.total);
      setPoolTime(data.fetchedAt);
      setPoolPage(p);
      setPoolState("ready");
    } catch (e) {
      setPoolState("error");
      setPoolError((e as Error).message);
    }
  }
  useEffect(() => {
    if ((view === "Meteora" || (view === "Vaults & Trade" && vaultDesk === "meteora")) && poolState === "idle")
      void fetchPools(1);
    // Load once when this view opens; manual refresh and pagination own subsequent loads.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, vaultDesk]);

  async function loadCult20IntoTray(openComposerAfter = false) {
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
          imageUrl: null,
          standard: ((c.standard as TokenStandard) ?? "spl"),
          decimals: typeof c.decimals === "number" ? c.decimals : 6,
          priceUsd: Number(c.livePriceUsd ?? c.referencePrice ?? 0),
          marketCapUsd: Number(c.marketCapUsd ?? 1),
          liquidityUsd: Number(c.liquidityUsd ?? 25_000),
          volume24hUsd: Number(c.volume24hUsd ?? 0),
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
      if (openComposerAfter) {
        setView("Create Index");
      }
    } catch (e) {
      setToast(e instanceof Error ? e.message : "Could not load CULT20.");
    } finally {
      setLoadingCult20(false);
    }
  }

  async function loadStarterPackIntoTray(
    pack: StarterIndexPack,
    openComposerAfter = true,
  ) {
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
        imageUrl: null,
        standard: ((c.standard as TokenStandard) ?? "spl"),
        decimals: typeof c.decimals === "number" ? c.decimals : 6,
        priceUsd: Number(c.livePriceUsd ?? c.referencePrice ?? 0),
        marketCapUsd: Number(c.marketCapUsd ?? 1),
        liquidityUsd: Number(c.liquidityUsd ?? 25_000),
        volume24hUsd: Number(c.volume24hUsd ?? 0),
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
      setToast(`Loaded ${items.length} memes from ${pack.name} — spin your own ticker & launch!`);
      if (openComposerAfter) {
        setView("Create Index");
      }
    } catch (e) {
      setToast(e instanceof Error ? e.message : "Could not load starter pack.");
    } finally {
      setLoadingCult20(false);
    }
  }

  function jumpToTradeVault(symbolOrAddress: string) {
    setFocusVaultQuery(symbolOrAddress);
    setVaultDesk("onchain");
    setView("Vaults & Trade");
  }

  function remixLeaderboardVault(b: LeaderboardBasket) {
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
    setToast(`Remixed ${b.name} ($${b.symbol}) into Create Index studio.`);
    setView("Create Index");
  }

  function toggleDraftToken(item: BasketDraftItem) {
    setBasketDraft((prev) => {
      const exists = prev.items.some((x) => x.mint === item.mint);
      if (exists) {
        return { ...prev, items: prev.items.filter((x) => x.mint !== item.mint) };
      }
      if (prev.items.length >= MAX_BASKET_CONSTITUENTS) {
        return prev;
      }
      return { ...prev, items: [...prev.items, item] };
    });
  }

  function bunchDraftTokens(
    meta: { name: string; ticker: string; metaTag: string },
    items: BasketDraftItem[],
  ) {
    setBasketDraft((prev) => ({
      ...prev,
      name: meta.name,
      ticker: meta.ticker,
      metaTag: meta.metaTag,
      items: items.slice(0, MAX_BASKET_CONSTITUENTS),
    }));
    setToast(`Bunched ${items.length} Solana tokens into ${meta.name}.`);
    setView("Create Index");
  }

  const inPaperSandbox = PAPER_SANDBOX_VIEWS.some((v) => v.id === view);
  function exportBasket() {
    const blob = new Blob(
      [
        JSON.stringify(
          {
            name: custom.name,
            mode: "sample",
            methodology: custom.rule,
            holdings: composition.map((h) => ({
              id: h.token.id,
              symbol: h.token.symbol,
              weight: h.weight,
            })),
          },
          null,
          2,
        ),
      ],
      { type: "application/json" },
    );
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "ajey-index.json";
    a.click();
    URL.revokeObjectURL(url);
    setToast("Basket recipe exported.");
  }
  const total = positions.reduce((s, p) => s + p.amount, 0) / 100;
  const holdingRows =
    selected?.holdings.filter((h) =>
      (h.token.symbol + " " + h.token.name)
        .toLowerCase()
        .includes(holdingQuery.toLowerCase()),
    ) ?? [];
  return (
    <>
      <VhsStrip channel={view} />
      <header className="header">
        <button
          className="brand-button"
          aria-label="Ajey home"
          onClick={() => setView("Discover & Metas")}
        >
          <Logo />
        </button>
        <nav aria-label="Main navigation">
          {PRIMARY_VIEWS.map((v) => {
            const isVaultActive =
              v === "Vaults & Trade" &&
              (view === "Vaults & Trade" ||
                view === "Explore" ||
                view === "On-chain" ||
                view === "Meteora");
            const active = view === v || isVaultActive;
            return (
              <button
                key={v}
                className={active ? "active" : ""}
                onClick={() => setView(v)}
              >
                {v}
                {v === "Create Index" && basketDraft.items.length > 0 && (
                  <span className="nav-new">{basketDraft.items.length}</span>
                )}
              </button>
            );
          })}
        </nav>
        <div className="header-right">
          <button
            type="button"
            className={xray ? "xray-toggle active" : "xray-toggle"}
            onClick={() => setXray((x) => !x)}
            aria-pressed={xray}
            title="Show live CoinGecko API endpoints powering each view"
          >
            <Eye size={14} /> API X-Ray
          </button>
          <button
            type="button"
            className={inPaperSandbox ? "sandbox-drawer-btn active" : "sandbox-drawer-btn"}
            onClick={() => setView(inPaperSandbox ? "Discover & Metas" : "Sandbox")}
          >
            <FlaskConical size={14} /> Paper Sandbox
          </button>
          <span className="network">
            <i /> Solana Devnet
          </span>
          <button
            className="wallet-button"
            onClick={() => {
              setWalletOptions(discoverWalletOptions());
              setWalletError("");
              setWalletModal(true);
            }}
          >
            <Wallet size={15} />
            {address
              ? `${address.slice(0, 4)}…${address.slice(-4)}`
              : "Connect wallet"}
          </button>
        </div>
      </header>
      {inPaperSandbox && (
        <div className="paper-sandbox-bar" role="navigation" aria-label="Paper sandbox views">
          <span className="paper-sandbox-tag">SIMULATED PAPER SANDBOX</span>
          <div className="paper-sandbox-links">
            {PAPER_SANDBOX_VIEWS.map((item) => (
              <button
                key={item.id}
                type="button"
                className={view === item.id ? "active" : ""}
                onClick={() => setView(item.id)}
              >
                {item.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            className="paper-exit-btn"
            onClick={() => setView("Discover & Metas")}
          >
            Exit to Live Markets <ArrowRight size={14} />
          </button>
        </div>
      )}
      <main>
        {view === "Discover & Metas" && (
          <div className="discover-layout">
            <DiscoverMetas
              draft={basketDraft}
              xray={xray}
              onToggleToken={toggleDraftToken}
              onBunchTokens={bunchDraftTokens}
              onLoadCult20={loadCult20IntoTray}
              onLoadStarterPack={loadStarterPackIntoTray}
              onTradeStarterSymbol={jumpToTradeVault}
              onNotify={setToast}
            />
            <BasketTray
              draft={basketDraft}
              onRemoveMint={(mint) =>
                setBasketDraft((prev) => ({
                  ...prev,
                  items: prev.items.filter((i) => i.mint !== mint),
                }))
              }
              onClear={() =>
                setBasketDraft((prev) => ({ ...prev, items: [] }))
              }
              onLoadCult20={() => void loadCult20IntoTray(false)}
              loadingCult20={loadingCult20}
              onOpenComposer={() => setView("Create Index")}
            />
          </div>
        )}
        {view === "Create Index" && (
          <ComposeStudio
            draft={basketDraft}
            xray={xray}
            address={address}
            onConnectWallet={() => {
              setWalletOptions(discoverWalletOptions());
              setWalletModal(true);
            }}
            signTransaction={async (tx) => {
              if (!provider.current?.signTransaction)
                throw new Error(
                  "Your wallet does not support Solana transaction signing.",
                );
              return provider.current.signTransaction(tx);
            }}
            onChangeDraft={(updater) => setBasketDraft(updater)}
            onLoadCult20={loadCult20IntoTray}
            onLoadStarterPack={loadStarterPackIntoTray}
            onOpenVaults={(focusAddr) => {
              if (focusAddr) setFocusVaultQuery(focusAddr);
              setVaultDesk("onchain");
              setView("Vaults & Trade");
            }}
            onOpenLeaderboards={() => setView("Leaderboards")}
            onBackToDiscover={() => setView("Discover & Metas")}
            onNotify={setToast}
          />
        )}
        {view === "Leaderboards" && (
          <Leaderboards
            xray={xray}
            onTradeVault={jumpToTradeVault}
            onRemixVault={remixLeaderboardVault}
            onOpenCreate={() => setView("Create Index")}
            onNotify={setToast}
          />
        )}
        {view === "Audit & Security" && (
          <div className="vaults-desk-wrap">
            <div className="vaults-subnav" role="tablist" aria-label="Security and wallet audit tabs">
              <button
                type="button"
                role="tab"
                aria-selected={auditTab === "security"}
                className={auditTab === "security" ? "active" : ""}
                onClick={() => setAuditTab("security")}
              >
                Distributed Admin &amp; Fee Security (5-Role Matrix)
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={auditTab === "wallet"}
                className={auditTab === "wallet" ? "active" : ""}
                onClick={() => setAuditTab("wallet")}
              >
                Wallet Rug &amp; Concentration Audit
              </button>
            </div>
            {auditTab === "security" ? (
              <SecurityAdminConsole
                connectedAddress={address}
                onConnectWallet={() => {
                  setWalletOptions(discoverWalletOptions());
                  setWalletModal(true);
                }}
                signTransaction={async (tx) => {
                  if (!provider.current?.signTransaction)
                    throw new Error(
                      "Your wallet does not support Solana transaction signing.",
                    );
                  return provider.current.signTransaction(tx);
                }}
                onNotify={setToast}
              />
            ) : (
              <WalletAudit
                connectedAddress={address}
                xray={xray}
                onConnectWallet={() => {
                  setWalletOptions(discoverWalletOptions());
                  setWalletModal(true);
                }}
                onDeriskIntoCult20={() => void loadCult20IntoTray(true)}
              />
            )}
          </div>
        )}
        {view === "Vaults & Trade" && (
          <div className="vaults-desk-wrap">
            <div className="vaults-subnav" role="tablist" aria-label="Vaults and trade desks">
              <button
                type="button"
                role="tab"
                aria-selected={vaultDesk === "onchain"}
                className={vaultDesk === "onchain" ? "active" : ""}
                onClick={() => setVaultDesk("onchain")}
              >
                Solana Devnet Vault Desk (v2)
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={vaultDesk === "indexes"}
                className={vaultDesk === "indexes" ? "active" : ""}
                onClick={() => setVaultDesk("indexes")}
              >
                Reference Indexes &amp; Markets
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={vaultDesk === "meteora"}
                className={vaultDesk === "meteora" ? "active" : ""}
                onClick={() => setVaultDesk("meteora")}
              >
                Meteora DLMM Pools
              </button>
              {vaultDesk === "v1" && (
                <button
                  type="button"
                  role="tab"
                  aria-selected
                  className="active"
                  onClick={() => setVaultDesk("v1")}
                >
                  Legacy v1 Prototype
                </button>
              )}
            </div>
            {vaultDesk === "indexes" && (
              <MarketTerminal
                onChain={() => setVaultDesk("onchain")}
                onPools={() => setVaultDesk("meteora")}
              />
            )}
            {vaultDesk === "onchain" && (
              <VaultDesk
                address={address}
                xray={xray}
                draft={basketDraft}
                focusVaultQuery={focusVaultQuery}
                onConnectWallet={() => {
                  setWalletOptions(discoverWalletOptions());
                  setWalletModal(true);
                }}
                signTransaction={async (tx) => {
                  if (!provider.current?.signTransaction)
                    throw new Error(
                      "Your wallet does not support Solana transaction signing.",
                    );
                  return provider.current.signTransaction(tx);
                }}
                onOpenLegacyLending={() => setVaultDesk("v1")}
                onNotify={setToast}
              />
            )}
            {vaultDesk === "v1" && (
              <Onchain
                address={address}
                connect={() => setWalletModal(true)}
                sign={async (tx) => {
                  if (!provider.current?.signTransaction)
                    throw new Error(
                      "Your wallet does not support Solana transaction signing.",
                    );
                  return provider.current.signTransaction(tx);
                }}
              />
            )}
          </div>
        )}
        {view === "Explore" && (
          <MarketTerminal
            onChain={() => {
              setVaultDesk("onchain");
              setView("Vaults & Trade");
            }}
            onPools={() => {
              setVaultDesk("meteora");
              setView("Vaults & Trade");
            }}
          />
        )}
        {view === "Sandbox" && (
          <>
            <section className="view-head">
              <div>
                <div className="eyebrow">PAPER TRADING · SAMPLE INDEXES</div>
                <h1>
                  <Chrome>Sandbox</Chrome>{" "}
                  <Neon className="h1-punch">practice round</Neon>
                </h1>
                <p className="workspace-intro">
                  One basket. A whole lot of culture. Try the Solana meme
                  market on sample data before anything touches a wallet.
                </p>
              </div>
              <div className="view-head-actions">
                <a className="primary" href="#indexes">
                  Explore indexes <ArrowUpRight size={17} />
                </a>
                <button
                  className="text-button"
                  onClick={() => setMethod(true)}
                >
                  How Ajey works <ArrowRight size={16} />
                </button>
              </div>
            </section>
            <section className="info-strip" aria-label="Index features">
              <div>
                <Layers size={18} />
                <p>
                  <b>Paper trading sandbox</b>
                  <span>Illustrative data only</span>
                </p>
              </div>
              <div>
                <RefreshCw size={18} />
                <p>
                  <b>Rules over impulse</b>
                  <span>Dynamic selection criteria</span>
                </p>
              </div>
              <div>
                <Globe size={18} />
                <p>
                  <b>Stack your exposure</b>
                  <span>Indexes made of indexes</span>
                </p>
              </div>
              <button onClick={() => setView("Meteora")}>
                <span className="live-dot" />
                <p>
                  <b>Meteora liquidity</b>
                  <span>
                    Explore live pools <ArrowUpRight size={12} />
                  </span>
                </p>
                <ChevronRight size={16} />
              </button>
            </section>
            <section id="indexes" className="index-section">
              <div className="section-heading">
                <div>
                  <div className="eyebrow muted">
                    PICK YOUR SIDE OF THE INTERNET
                  </div>
                  <h2>
                    Find your index
                    <span className="count">{indexes.length}</span>
                  </h2>
                </div>
                <div className="sample-label">
                  <span /> Sample indexes{" "}
                  <button
                    className="icon-button"
                    aria-label="About sample data"
                    onClick={() => setMethod(true)}
                  >
                    <Info size={14} />
                  </button>
                </div>
              </div>
              <div className="filter-row">
                <div className="filters" aria-label="Index categories">
                  {[
                    "All indexes",
                    "Large cap",
                    "Mid cap",
                    "New graduates",
                    "Culture",
                    "Broad market",
                  ].map((c) => (
                    <button
                      key={c}
                      aria-pressed={category === c}
                      className={category === c ? "selected" : ""}
                      onClick={() => setCategory(c)}
                    >
                      {c}
                    </button>
                  ))}
                </div>
                <div className="search-sort">
                  <label className="search">
                    <Search size={15} />
                    <input
                      aria-label="Search indexes"
                      placeholder="Search indexes"
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                    />
                  </label>
                  <label className="sort">
                    <SlidersHorizontal size={16} />
                    <select
                      aria-label="Sort indexes"
                      value={sort}
                      onChange={(e) => setSort(e.target.value)}
                    >
                      <option value="featured">Featured</option>
                      <option value="count">Most memes</option>
                      <option value="performance">Sample return</option>
                    </select>
                  </label>
                </div>
              </div>
              <div className="index-grid">
                {filtered.map((i, n) => (
                  <button
                    className="index-card"
                    key={i.id}
                    onClick={() => open(i)}
                    style={{ "--accent": i.color } as React.CSSProperties}
                  >
                    <div className="card-top">
                      <span className="index-icon">{i.icon}</span>
                      <span className="category-pill">{i.category}</span>
                      <ArrowUpRight className="card-arrow" size={18} />
                    </div>
                    <h3>
                      {i.name}
                      <span>{i.ticker}</span>
                    </h3>
                    <p>{i.description}</p>
                    <div className="card-performance">
                      <b className={i.change < 0 ? "negative" : "positive"}>
                        {i.change > 0 ? "+" : ""}
                        {i.change.toFixed(2)}%{" "}
                        <span>{i.change > 0 ? "↗" : "↘"}</span>
                      </b>
                      <span>7D · SAMPLE</span>
                    </div>
                    <Line
                      seed={n + 1}
                      color={i.change < 0 ? "#db85a5" : i.color}
                    />
                    <div className="card-bottom">
                      <Avatars holdings={i.holdings} />
                      <span>
                        <b>{i.count.toLocaleString()}</b> memes
                      </span>
                    </div>
                  </button>
                ))}
              </div>
              {filtered.length === 0 && (
                <div className="empty">
                  <Search />
                  <h3>No indexes match.</h3>
                  <button
                    className="secondary"
                    onClick={() => {
                      setQuery("");
                      setCategory("All indexes");
                    }}
                  >
                    Clear filters
                  </button>
                </div>
              )}
            </section>
            <section className="compose-banner">
              <div className="stacked-icon">
                <Layers size={28} />
              </div>
              <div>
                <span className="eyebrow">
                  YOUR CONVICTION. YOUR COMPOSITION.
                </span>
                <h3>The whole market. Or your own little corner.</h3>
                <p>Mix indexes, set your weights, make it yours.</p>
              </div>
              <button className="secondary" onClick={() => setView("Compose")}>
                Build an index <Plus size={16} />
              </button>
            </section>
          </>
        )}
        {view === "On-chain" && (
          <Onchain
            address={address}
            connect={() => setWalletModal(true)}
            sign={async (tx) => {
              if (!provider.current?.signTransaction)
                throw new Error(
                  "Your wallet does not support Solana transaction signing.",
                );
              return provider.current.signTransaction(tx);
            }}
          />
        )}
        {view === "My portfolio" && (
          <section className="workspace-section">
            <div className="eyebrow">YOUR CORNER OF THE INTERNET</div>
            <div className="section-heading">
              <h1>My portfolio</h1>
              <span className="sample-label">
                Paper portfolio · saved on this device
              </span>
            </div>
            <div className="portfolio-summary">
              <div>
                <span>Simulated allocation</span>
                <strong>{money(total)}</strong>
              </div>
              <div>
                <span>Positions</span>
                <strong>{positions.length}</strong>
              </div>
              <div>
                <span>Unique memes</span>
                <strong>
                  {new Set(
                    positions.flatMap((p) => p.holdings.map((h) => h.token.id)),
                  ).size.toLocaleString()}
                </strong>
              </div>
            </div>
            <p className="notice">
              <Info size={16} /> This is a paper portfolio at entry value. It
              does not track live returns or hold real assets.
            </p>
            {!positions.length ? (
              <HostState state="empty" title="Your first basket is waiting.">
                <p>Try an allocation and see how your exposure stacks up.</p>
                <button className="primary" onClick={() => setView("Explore")}>
                  Find an index <ArrowUpRight size={16} />
                </button>
              </HostState>
            ) : (
              <div className="position-list">
                {positions.map((p) => (
                  <div className="position" key={p.id}>
                    <div className="index-icon">◈</div>
                    <div>
                      <h3>{p.name}</h3>
                      <p>
                        {(p.amount / 100).toFixed(2)} index receipts ·{" "}
                        {p.holdings.length.toLocaleString()} memes ·{" "}
                        {new Date(p.date).toLocaleDateString()}
                      </p>
                    </div>
                    <b>{money(p.amount / 100)}</b>
                    <button
                      className="icon-button"
                      aria-label={`Remove ${p.name} simulation`}
                      onClick={() => {
                        const remaining = positions
                          .filter(
                            (x) => x.id !== p.id && x.indexId === p.indexId,
                          )
                          .reduce((s, x) => s + x.amount / 100, 0);
                        if (remaining < (lending.collateral[p.indexId] ?? 0)) {
                          setToast(
                            "Release this index’s lending collateral before removing the simulation.",
                          );
                          return;
                        }
                        setPositions(positions.filter((x) => x.id !== p.id));
                        setToast("Simulation removed.");
                      }}
                    >
                      <X size={18} />
                    </button>
                  </div>
                ))}
                <button
                  className="secondary"
                  onClick={() => setView("Explore")}
                >
                  <Plus size={16} /> Add a basket
                </button>
              </div>
            )}
          </section>
        )}
        {view === "Compose" && (
          <section className="workspace-section">
            <div className="eyebrow">A LITTLE OF THIS. A LITTLE OF THAT.</div>
            <h1>Stack your conviction.</h1>
            <p className="workspace-intro">
              Mix indexes into one basket. We merge overlapping memes so you can
              see your actual exposure.
            </p>
            <div className="composer-grid">
              <div className="panel">
                <label className="field-label" htmlFor="index-name">
                  Your index name
                </label>
                <input
                  id="index-name"
                  className="text-input"
                  maxLength={40}
                  value={composerName}
                  onChange={(e) => setComposerName(e.target.value)}
                />
                <div className="panel-heading">
                  <h3>Build your blend</h3>
                  <span>{weights.reduce((s, w) => s + w, 0)}% / 100%</span>
                </div>
                {parts.map((p, n) => (
                  <div className="blend-row" key={n}>
                    <span
                      className="index-icon"
                      style={{ color: indexes.find((i) => i.id === p)?.color }}
                    >
                      {indexes.find((i) => i.id === p)?.icon}
                    </span>
                    <select
                      aria-label={`Index ${n + 1}`}
                      value={p}
                      onChange={(e) =>
                        setParts(
                          parts.map((v, i) => (i === n ? e.target.value : v)),
                        )
                      }
                    >
                      {indexes.map((i) => (
                        <option key={i.id} value={i.id}>
                          {i.name}
                        </option>
                      ))}
                    </select>
                    <label>
                      <input
                        aria-label={`Weight ${n + 1}`}
                        type="number"
                        min="0"
                        max="100"
                        step="1"
                        value={weights[n]}
                        onChange={(e) =>
                          setWeights(
                            weights.map((v, i) =>
                              i === n
                                ? Math.max(
                                    0,
                                    Math.min(100, Number(e.target.value)),
                                  )
                                : v,
                            ),
                          )
                        }
                      />
                      %
                    </label>
                  </div>
                ))}
                <button
                  className="text-button"
                  onClick={() => {
                    const n = parts.length;
                    setWeights(
                      parts.map(
                        (_, i) => Math.floor(100 / n) + (i < 100 % n ? 1 : 0),
                      ),
                    );
                  }}
                >
                  Equal weights <RefreshCw size={14} />
                </button>
                <div className="allocation-bar">
                  {parts.map((p, i) => (
                    <span
                      key={i}
                      style={{
                        width: `${weights[i]}%`,
                        background: indexes.find((x) => x.id === p)?.color,
                      }}
                    />
                  ))}
                </div>
                {!composition.length && (
                  <p className="error" role="alert">
                    Your allocations must add up to 100%.
                  </p>
                )}
                <p className="subtle">
                  Sample baskets only. A recipe is not an on-chain token.
                </p>
              </div>
              <div className="panel composition-preview">
                <div className="eyebrow">LOOK THROUGH THE LAYERS</div>
                <h2>{custom.name}</h2>
                <div className="big-count">
                  {composition.length.toLocaleString()}
                  <span>unique memes</span>
                </div>
                <p>
                  {composition.length
                    ? `${parts.reduce((s, p, i) => s + (weights[i] > 0 ? indexes.find((x) => x.id === p)!.count : 0), 0) - composition.length} overlapping positions merged.`
                    : "Set your weights to reveal your basket."}
                </p>
                <div className="exposure-list">
                  {composition.slice(0, 5).map((h) => (
                    <div key={h.token.id}>
                      <span>
                        {h.token.emoji} {h.token.symbol}
                      </span>
                      <div>
                        <i
                          style={{
                            width: `${Math.max(1, h.weight * 1000)}%`,
                            background: h.token.color,
                          }}
                        />
                      </div>
                      <b>{(h.weight * 100).toFixed(2)}%</b>
                    </div>
                  ))}
                </div>
                <button
                  className="primary full"
                  disabled={!composition.length}
                  onClick={() => open(custom)}
                >
                  Simulate this index <ArrowUpRight size={16} />
                </button>
                <button
                  className="text-button full"
                  disabled={!composition.length}
                  onClick={exportBasket}
                >
                  <Download size={15} /> Export basket recipe
                </button>
              </div>
            </div>
          </section>
        )}
        {view === "Lend & borrow" && (
          <Lending
            positions={positions}
            onExplore={() => setView("Explore")}
            onUpdate={setLending}
          />
        )}
        {(view === "Meteora" || (view === "Vaults & Trade" && vaultDesk === "meteora")) && (
          <section className="workspace-section">
            <div className="eyebrow">THE LIQUIDITY LAYER</div>
            <div className="section-heading">
              <h1>Inside Meteora.</h1>
              <button
                className="secondary"
                disabled={poolState === "loading"}
                onClick={() => fetchPools()}
              >
                <RefreshCw
                  size={15}
                  className={poolState === "loading" ? "spin" : ""}
                />{" "}
                Refresh pools
              </button>
            </div>
            <p className="workspace-intro">
              Live Solana DLMM pools from Meteora’s public API. These are
              liquidity pools, not Ajey index constituents.
            </p>
            <div className="live-caption">
              <span className="live-dot" />
              {poolState === "ready"
                ? `${poolTotal.toLocaleString()} pools · retrieved ${new Date(poolTime).toLocaleTimeString()}`
                : "Meteora DLMM · mainnet data"}
            </div>
            {poolState === "loading" && (
              <HostState state="loading" title="Finding liquidity across the internet…" />
            )}
            {poolState === "error" && (
              <HostState state="error" title="Pool data is taking a break.">
                <p className="error">{poolError}</p>
                <button className="secondary" onClick={() => fetchPools()}>
                  Try again
                </button>
              </HostState>
            )}
            {poolState === "ready" && (
              <>
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Pool</th>
                        <th>Liquidity</th>
                        <th>24h volume</th>
                        <th>Base fee</th>
                        <th />
                      </tr>
                    </thead>
                    <tbody>
                      {pools.map((p) => (
                        <tr key={p.address}>
                          <td>
                            <b>{p.name}</b>
                            <small>
                              {p.address.slice(0, 6)}…{p.address.slice(-6)}
                            </small>
                          </td>
                          <td>${compact(p.tvl)}</td>
                          <td>${compact(p.volume)}</td>
                          <td>{p.fee.toFixed(2)}%</td>
                          <td>
                            <a
                              href={`https://app.meteora.ag/dlmm/${p.address}`}
                              target="_blank"
                              rel="noreferrer"
                              aria-label={`Open ${p.name} on Meteora`}
                            >
                              <ArrowUpRight size={18} />
                            </a>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="pagination">
                  <button
                    disabled={poolPage === 1}
                    onClick={() => fetchPools(poolPage - 1)}
                  >
                    Previous
                  </button>
                  <span>Page {poolPage}</span>
                  <button
                    disabled={poolPage * 10 >= poolTotal}
                    onClick={() => fetchPools(poolPage + 1)}
                  >
                    Next
                  </button>
                </div>
              </>
            )}
          </section>
        )}
        <footer>
          <Logo />
          <p>Less single-coin risk. Still very much memecoins.</p>
          <div>
            <button onClick={() => setMethod(true)}>Sandbox rules</button>
            <button onClick={() => setView("Meteora")}>
              Meteora <ExternalLink size={12} />
            </button>
            <span>
              <i className="live-dot" /> Built for Solana
            </span>
          </div>
        </footer>
      </main>
      {selected && (
        <Modal label={selected.name} onClose={() => setSelected(null)}>
          <div className="detail-heading">
            <span className="index-icon" style={{ color: selected.color }}>
              {selected.icon}
            </span>
            <span className="category-pill">{selected.category}</span>
            <span className="sample-label">Sample basket</span>
          </div>
          <h2>{selected.name}</h2>
          <p className="modal-description">{selected.description}</p>
          <div className="detail-tabs">
            {(["Overview", "Holdings", "Methodology"] as const).map((t) => (
              <button
                className={tab === t ? "active" : ""}
                key={t}
                onClick={() => setTab(t)}
              >
                {t}
              </button>
            ))}
          </div>
          {tab === "Overview" && (
            <>
              <div className="detail-stats">
                <div>
                  <span>Constituents</span>
                  <b>{selected.count.toLocaleString()}</b>
                </div>
                <div>
                  <span>Risk level</span>
                  <b>{selected.risk}</b>
                </div>
                <div>
                  <span>Weighting</span>
                  <b>{selected.id === "custom" ? "Blended" : "Equal"}</b>
                </div>
              </div>
              <div className="chart-heading">
                <span>Illustrative performance · not a backtest</span>
                <div>
                  {["1D", "1W", "1M"].map((r) => (
                    <button
                      key={r}
                      className={range === r ? "active" : ""}
                      onClick={() => setRange(r)}
                    >
                      {r}
                    </button>
                  ))}
                </div>
              </div>
              <Line
                seed={
                  indexes.findIndex((x) => x.id === selected.id) +
                  ["1D", "1W", "1M"].indexOf(range) +
                  2
                }
                color={selected.color}
                large
              />
              <div className="chart-dates">
                <span>START</span>
                <span>ILLUSTRATION</span>
                <span>END</span>
              </div>
            </>
          )}
          {tab === "Holdings" && (
            <>
              <label className="search holdings-search">
                <Search size={16} />
                <input
                  aria-label="Search holdings"
                  placeholder="Search all holdings"
                  value={holdingQuery}
                  onChange={(e) => {
                    setHoldingQuery(e.target.value);
                    setPage(1);
                  }}
                />
              </label>
              <div className="holdings-list">
                {holdingRows.slice((page - 1) * 10, page * 10).map((h) => (
                  <div key={h.token.id}>
                    <span
                      className="token-avatar"
                      style={{ background: h.token.color }}
                    >
                      {h.token.emoji}
                    </span>
                    <span>
                      <b>{h.token.symbol}</b>
                      <small>{h.token.name}</small>
                    </span>
                    <b>{(h.weight * 100).toFixed(3)}%</b>
                  </div>
                ))}
                {!holdingRows.length && <p>No matching holdings.</p>}
              </div>
              <div className="pagination">
                <button disabled={page === 1} onClick={() => setPage(page - 1)}>
                  Previous
                </button>
                <span>
                  {page} / {Math.max(1, Math.ceil(holdingRows.length / 10))}
                </span>
                <button
                  disabled={page * 10 >= holdingRows.length}
                  onClick={() => setPage(page + 1)}
                >
                  Next
                </button>
              </div>
            </>
          )}
          {tab === "Methodology" && (
            <div className="method-copy">
              <h3>The rules of this basket</h3>
              <p>{selected.rule}</p>
              <p>
                The index engine reselects members when given a refreshed
                universe. This preview uses fixed illustrative data; no
                background trading or rebalancing takes place.
              </p>
              <p>
                Memecoins can lose all their value. A broader basket reduces
                exposure to one token, but does not remove market, liquidity, or
                smart-contract risk.
              </p>
            </div>
          )}
          <div className="order-panel">
            <div className="panel-heading">
              <h3>Try an allocation</h3>
              <span>Simulation only</span>
            </div>
            <label className="amount-input">
              <span>$</span>
              <input
                aria-label="Simulation amount in USD"
                inputMode="decimal"
                value={amount}
                onChange={(e) => {
                  setAmount(e.target.value);
                  setOrderError("");
                }}
              />
              <b>USD</b>
            </label>
            <div className="quick-amounts">
              {["100", "500", "1000"].map((a) => (
                <button
                  key={a}
                  onClick={() => {
                    setAmount(a);
                    setOrderError("");
                  }}
                >
                  ${a}
                </button>
              ))}
            </div>
            {orderError && (
              <p className="error" role="alert">
                {orderError}
              </p>
            )}
            <button className="primary full" onClick={simulate}>
              Add to paper portfolio <ArrowUpRight size={17} />
            </button>
            <p>No wallet needed. No money moves. Saved on this device.</p>
          </div>
        </Modal>
      )}
      {walletModal && (
        <Modal
          label="Connect a Solana wallet"
          onClose={() => setWalletModal(false)}
        >
          <span className="modal-symbol">
            <Wallet size={28} />
          </span>
          <h2>{address ? "Your Solana wallet" : "Your wallet. Your world."}</h2>
          <p className="modal-description">
            {address
              ? "Connected to Ajey. The On-chain view requests explicit approval for devnet transactions."
              : "Connect a Solana wallet to make yourself at home. Exploring and simulating are free."}
          </p>
          {address ? (
            <>
              <code className="wallet-address">{address}</code>
              <div className="dual-btn-row" style={{ marginBottom: "10px" }}>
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
              <button
                className="text-button full"
                onClick={async () => {
                  try {
                    await provider.current?.disconnect?.();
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
                  <span className={opt.installed ? "wallet-status-tag ready" : "wallet-status-tag"}>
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
              ? "Waiting for your wallet…"
              : "We never ask for your recovery phrase."}
          </p>
        </Modal>
      )}
      {method && (
        <Modal label="How Ajey works" onClose={() => setMethod(false)}>
          <span className="modal-symbol">
            <BookOpen size={28} />
          </span>
          <div className="eyebrow">THE METHOD BEHIND THE MEMES</div>
          <h2>Own a slice of the chaos.</h2>
          <div className="method-copy">
            <h3>Pick a universe</h3>
            <p>
              Choose broad exposure, larger caps, emerging tokens, or recent
              graduates. Membership follows explicit market-cap, age, graduation
              and liquidity rules.
            </p>
            <h3>Make it your mix</h3>
            <p>
              Combine indexes with custom weights. Ajey looks through each layer
              and merges repeated tokens, including baskets with more than 1,000
              sample constituents.
            </p>
            <h3>See what is real</h3>
            <p>
              Index returns, constituents and charts are illustrative. Paper
              positions stay in this browser. The Meteora page separately
              fetches live mainnet pool data and links to the source.
            </p>
            <h3>From recipe to redeemable token</h3>
            <p>
              The On-chain screen connects wallet-signed transactions to a
              verified Solana devnet market when deployment is enabled. Receipts
              can back isolated test-USDC loans. The lending sandbox is a
              separate paper simulation. Mainnet launch requires production
              pricing, liquidation services, liquidity integration and
              independent security review.
            </p>
            <p className="notice">
              Diversification doesn’t make memecoins safe. Liquidity can
              disappear and all tokens in a basket can fall together.
            </p>
          </div>
          <button className="primary full" onClick={() => setMethod(false)}>
            Find my corner <ArrowUpRight size={16} />
          </button>
        </Modal>
      )}
      {toast && (
        <div className="toast" role="status">
          <Check size={17} />
          {toast}
          <button
            aria-label="Dismiss notification"
            onClick={() => setToast("")}
          >
            <X size={15} />
          </button>
        </div>
      )}
    </>
  );
}
