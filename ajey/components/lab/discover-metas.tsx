"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  AlertTriangle,
  Bot,
  Cat,
  Check,
  ChevronLeft,
  ChevronRight,
  Crown,
  Dog,
  ExternalLink,
  Flame,
  Gauge,
  Layers,
  Newspaper,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Rocket,
  Search,
  Share2,
  ShieldAlert,
  ShieldCheck,
  TrendingDown,
  TrendingUp,
  Users,
  Zap,
} from "lucide-react";
import { Chrome, Neon } from "@/components/landing/ui";
import {
  STARTER_MEME_INDEXES,
  buildVaultSharePermalink,
  type StarterIndexPack,
} from "@/lib/starter-indexes";
import {
  ApiXrayInspector,
  CoinGeckoAttribution,
  type XrayTraceItem,
} from "./attribution";
import {
  formatCompactUsd,
  formatTokenPrice,
  MAX_BASKET_CONSTITUENTS,
  type BasketDraft,
  type BasketDraftItem,
} from "./basket-state";
import type { RiskVerdict } from "@/lib/coingecko/risk-engine";
import type { TokenStandard } from "@/lib/coingecko/solana-mints";

type MetaTopToken = {
  mint: string;
  symbol: string;
  imageUrl: string | null;
  priceChange24hPct: number | null;
};

type MetaRow = {
  id: string;
  name: string;
  description: string;
  h1VolChangePct: number;
  h6VolChangePct: number;
  h24VolChangePct: number;
  reserveUsd: number;
  fdvUsd: number;
  h24VolumeUsd: number;
  h24TxCount: number;
  heatScore: number;
  momentumLabel: "SURGING" | "ACTIVE" | "COOLING";
  liquidityGrade: "DEEP" | "MODERATE" | "THIN";
  avgPriceChange24hPct?: number | null;
  topTokens?: MetaTopToken[];
};

type LiveStarterVaultInfo = {
  symbol: string;
  navPerShareUsd: number;
  return24hPct: number | null;
  constituents: Array<{
    mint: string;
    symbol: string;
    priceUsd: number;
    imageUrl?: string | null;
    priceChange24hPct?: number | null;
  }>;
};

type RegimeData = {
  regime: {
    score: number | null;
    sentiment: string;
    delta7d: number | null;
    marketCapChange24hPct: number | null;
    solDominancePct: number | null;
  };
  trending: Array<{
    id: string;
    symbol: string;
    name: string;
    thumb: string;
    priceChange24hPct: number | null;
  }>;
  headlines: Array<{
    title: string;
    url: string;
    source: string;
    postedAt: string;
  }>;
  _xray?: XrayTraceItem[];
};

type DiscoverTokenRow = {
  mint: string;
  symbol: string;
  name: string;
  imageUrl: string | null;
  decimals: number | null;
  standard: TokenStandard;
  primaryPoolAddress?: string;
  dex?: string | null;
  priceUsd: number;
  marketCapUsd: number | null;
  fdvUsd: number | null;
  liquidityUsd: number;
  volume24hUsd: number;
  priceChange1hPct?: number | null;
  priceChange6hPct?: number | null;
  priceChange24hPct?: number | null;
  buys1h?: number;
  sells1h?: number;
  gtScore: number | null;
  lpAdjustedTop10Pct: number | null;
  holderChange7dPct?: number | null;
  holderConviction?: "GROWING" | "STEADY" | "BLEEDING" | "UNKNOWN" | null;
  lpNetFlowUsd?: number | null;
  lpRugAlert?: boolean;
  depthBudgetUsd: number;
  risk: {
    verdict: RiskVerdict;
    score: number;
    flags: string[];
  };
};

type Lane = "megafilter" | "trending" | "new" | "cult20" | "category" | "search";

type Props = {
  draft: BasketDraft;
  xray: boolean;
  onToggleToken: (item: BasketDraftItem) => void;
  onBunchTokens: (
    meta: { name: string; ticker: string; metaTag: string },
    items: BasketDraftItem[],
  ) => void;
  onLoadCult20: (openComposerAfter?: boolean) => Promise<void>;
  onLoadStarterPack: (pack: StarterIndexPack, openComposerAfter?: boolean) => Promise<void>;
  onTradeStarterSymbol: (symbol: string) => void;
  onNotify: (msg: string) => void;
};

function toDraftItem(row: DiscoverTokenRow): BasketDraftItem {
  return {
    mint: row.mint,
    symbol: row.symbol,
    name: row.name,
    imageUrl: row.imageUrl,
    standard: row.standard ?? "spl",
    decimals: row.decimals ?? 6,
    priceUsd: row.priceUsd || 0,
    priceChange24hPct: row.priceChange24hPct ?? null,
    marketCapUsd: row.marketCapUsd ?? row.fdvUsd ?? Math.max(1, row.liquidityUsd * 4),
    liquidityUsd: row.liquidityUsd || 0,
    volume24hUsd: row.volume24hUsd || 0,
    primaryPoolAddress: row.primaryPoolAddress,
    gtScore: row.gtScore,
    lpAdjustedTop10Pct: row.lpAdjustedTop10Pct,
    holderChange7dPct: row.holderChange7dPct ?? null,
    holderConviction: row.holderConviction ?? null,
    lpRugAlert: row.lpRugAlert ?? false,
    verdict: row.risk.verdict,
  };
}

function PctCell({ value }: { value: number | null | undefined }) {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return <span className="lab-muted">—</span>;
  }
  const cls = value > 0 ? "lab-pos" : value < 0 ? "lab-neg" : "lab-muted";
  return (
    <span className={cls}>
      {value > 0 ? "+" : ""}
      {value.toFixed(2)}%
    </span>
  );
}

function IndexEmblem({ id, accent }: { id: string; accent: string }) {
  const icon =
    id === "cult20" ? (
      <Crown size={20} />
    ) : id === "dogpnd" ? (
      <Dog size={20} />
    ) : id === "catcbl" ? (
      <Cat size={20} />
    ) : id === "trench" ? (
      <Flame size={20} />
    ) : id === "aislop" ? (
      <Bot size={20} />
    ) : (
      <Zap size={20} />
    );

  return (
    <span
      className="carousel-emblem"
      style={{
        color: accent,
        borderColor: `${accent}55`,
        background: `radial-gradient(circle at 30% 30%, ${accent}33, rgba(13,4,32,0.9))`,
      }}
      aria-hidden="true"
    >
      {icon}
    </span>
  );
}

function NarrativeEmblem({ id, name }: { id: string; name: string }) {
  const hay = `${id} ${name}`.toLowerCase();
  if (/ai|agent|bot|slop|neural|gpt/.test(hay)) {
    return (
      <span className="carousel-emblem narrative-ai" aria-hidden="true">
        <Bot size={19} />
      </span>
    );
  }
  if (/cat|feline|kitty|popcat|mew/.test(hay)) {
    return (
      <span className="carousel-emblem narrative-cat" aria-hidden="true">
        <Cat size={19} />
      </span>
    );
  }
  if (/dog|shib|doge|bonk|animal|pet|frog|pepe/.test(hay)) {
    return (
      <span className="carousel-emblem narrative-dog" aria-hidden="true">
        <Dog size={19} />
      </span>
    );
  }
  if (/pump|launch|moon|rocket|trench|degen/.test(hay)) {
    return (
      <span className="carousel-emblem narrative-pump" aria-hidden="true">
        <Rocket size={19} />
      </span>
    );
  }
  if (/polit|trump|usa|election|news/.test(hay)) {
    return (
      <span className="carousel-emblem narrative-news" aria-hidden="true">
        <Zap size={19} />
      </span>
    );
  }
  return (
    <span className="carousel-emblem narrative-flame" aria-hidden="true">
      <Flame size={19} />
    </span>
  );
}

/** Smooth full-width horizontal auto-scrolling carousel (pauses cleanly on hover/focus + manual step buttons). */
function AutoScrollRail({
  ariaLabel,
  paused,
  speedPxPerSec = 34,
  children,
}: {
  ariaLabel: string;
  paused: boolean;
  speedPxPerSec?: number;
  children: React.ReactNode;
}) {
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const hoveringRef = useRef(false);

  useEffect(() => {
    const el = scrollerRef.current;
    if (!el || paused) return;

    let rafId = 0;
    let lastTs = performance.now();
    let carry = 0;

    const tick = (now: number) => {
      const dt = Math.min(0.08, (now - lastTs) / 1000);
      lastTs = now;
      if (!hoveringRef.current && el.scrollWidth > el.clientWidth + 4) {
        carry += speedPxPerSec * dt;
        if (carry >= 1) {
          const step = Math.floor(carry);
          carry -= step;
          el.scrollLeft += step;
          const half = el.scrollWidth / 2;
          if (el.scrollLeft >= half) {
            el.scrollLeft -= half;
          }
        }
      }
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [paused, speedPxPerSec]);

  function nudge(dir: -1 | 1) {
    const el = scrollerRef.current;
    if (!el) return;
    el.scrollBy({ left: dir * 340, behavior: "smooth" });
  }

  return (
    <div
      className="full-carousel-frame"
      onMouseEnter={() => {
        hoveringRef.current = true;
      }}
      onMouseLeave={() => {
        hoveringRef.current = false;
      }}
      onFocusCapture={() => {
        hoveringRef.current = true;
      }}
      onBlurCapture={() => {
        hoveringRef.current = false;
      }}
    >
      <button
        type="button"
        className="carousel-arrow left"
        onClick={() => nudge(-1)}
        aria-label={`Scroll ${ariaLabel} left`}
      >
        <ChevronLeft size={18} />
      </button>
      <div className="full-carousel-scroller" ref={scrollerRef} role="region" aria-label={ariaLabel}>
        <div className="full-carousel-track">{children}</div>
        <div className="full-carousel-track" aria-hidden="true">
          {children}
        </div>
      </div>
      <button
        type="button"
        className="carousel-arrow right"
        onClick={() => nudge(1)}
        aria-label={`Scroll ${ariaLabel} right`}
      >
        <ChevronRight size={18} />
      </button>
    </div>
  );
}

export default function DiscoverMetas({
  draft,
  xray,
  onToggleToken,
  onBunchTokens,
  onLoadCult20,
  onLoadStarterPack,
  onTradeStarterSymbol,
  onNotify,
}: Props) {
  const [copiedStarter, setCopiedStarter] = useState<string | null>(null);
  const [indexAutoPaused, setIndexAutoPaused] = useState(false);
  const [metaAutoPaused, setMetaAutoPaused] = useState(false);

  const [liveVaultMap, setLiveVaultMap] = useState<Record<string, LiveStarterVaultInfo>>({});
  const [coin24hBySymbol, setCoin24hBySymbol] = useState<
    Record<string, { change24hPct: number | null; imageUrl: string | null }>
  >({});
  const [regimeData, setRegimeData] = useState<RegimeData | null>(null);

  const [metaSort, setMetaSort] = useState<"heat" | "volume" | "surge">("heat");
  const [metas, setMetas] = useState<MetaRow[]>([]);
  const [metaLoading, setMetaLoading] = useState(true);
  const [metaError, setMetaError] = useState("");
  const [metaTraces, setMetaTraces] = useState<XrayTraceItem[]>([]);
  const [bunchingId, setBunchingId] = useState<string | null>(null);

  const [lane, setLane] = useState<Lane>("megafilter");
  const [activeCategory, setActiveCategory] = useState<{ id: string; name: string } | null>(null);
  const [searchInput, setSearchInput] = useState("");
  const [appliedQuery, setAppliedQuery] = useState("");
  const [tokens, setTokens] = useState<DiscoverTokenRow[]>([]);
  const [tokensLoading, setTokensLoading] = useState(true);
  const [tokensError, setTokensError] = useState("");
  const [tokenTraces, setTokenTraces] = useState<XrayTraceItem[]>([]);

  const selectedMints = useMemo(() => new Set(draft.items.map((i) => i.mint)), [draft.items]);

  // Load live vault 24h returns, CULT20 constituent avatars/24h moves, and CoinGecko Regime strip in parallel
  useEffect(() => {
    let cancelled = false;

    async function hydrateLiveCards() {
      const [basketsRes, cultRes, regimeRes] = await Promise.allSettled([
        fetch("/api/v2/baskets", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)),
        fetch("/api/cg/cult20-audit").then((r) => (r.ok ? r.json() : null)),
        fetch("/api/cg/regime").then((r) => (r.ok ? r.json() : null)),
      ]);

      if (cancelled) return;

      if (basketsRes.status === "fulfilled" && basketsRes.value?.baskets) {
        const nextMap: Record<string, LiveStarterVaultInfo> = {};
        for (const b of basketsRes.value.baskets as Array<{
          symbol: string;
          navPerShareUsd: number;
          return24hPct: number | null;
          constituents: LiveStarterVaultInfo["constituents"];
        }>) {
          const sym = b.symbol.toUpperCase();
          if (!nextMap[sym]) {
            nextMap[sym] = {
              symbol: sym,
              navPerShareUsd: b.navPerShareUsd,
              return24hPct: b.return24hPct,
              constituents: b.constituents ?? [],
            };
          }
        }
        setLiveVaultMap(nextMap);
      }

      if (cultRes.status === "fulfilled" && cultRes.value?.constituents) {
        const nextCoins: Record<string, { change24hPct: number | null; imageUrl: string | null }> =
          {};
        for (const c of cultRes.value.constituents as Array<{
          symbol: string;
          priceChange24hPct?: number | null;
          imageUrl?: string | null;
        }>) {
          nextCoins[c.symbol.toUpperCase()] = {
            change24hPct:
              typeof c.priceChange24hPct === "number" ? c.priceChange24hPct : null,
            imageUrl: c.imageUrl ?? null,
          };
        }
        setCoin24hBySymbol(nextCoins);
      }

      if (regimeRes.status === "fulfilled" && regimeRes.value?.regime) {
        setRegimeData(regimeRes.value as RegimeData);
      }
    }

    void hydrateLiveCards();
    return () => {
      cancelled = true;
    };
  }, []);

  const loadMetas = useCallback(async (sortMode: "heat" | "volume" | "surge") => {
    setMetaLoading(true);
    setMetaError("");
    try {
      const res = await fetch(`/api/cg/metas?sort=${sortMode}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Unable to load narratives.");
      setMetas(json.metas ?? []);
      setMetaTraces(json._xray ?? []);
    } catch (e) {
      setMetaError(e instanceof Error ? e.message : "Unable to load narratives.");
    } finally {
      setMetaLoading(false);
    }
  }, []);

  useEffect(() => {
    const t = setTimeout(() => void loadMetas(metaSort), 0);
    return () => clearTimeout(t);
  }, [loadMetas, metaSort]);

  const loadTokens = useCallback(
    async (targetLane: Lane, cat?: { id: string; name: string } | null, q?: string) => {
      setTokensLoading(true);
      setTokensError("");
      try {
        if (targetLane === "cult20") {
          const res = await fetch("/api/cg/cult20-audit");
          const json = await res.json();
          if (!res.ok) throw new Error(json.error || "Unable to load CULT20 audit.");
          const mapped: DiscoverTokenRow[] = (json.constituents ?? []).map(
            (c: Record<string, unknown>) => ({
              mint: String(c.mint),
              symbol: String(c.symbol),
              name: String(c.name),
              imageUrl: typeof c.imageUrl === "string" ? c.imageUrl : null,
              decimals: typeof c.decimals === "number" ? c.decimals : 6,
              standard: (c.standard as TokenStandard) ?? "spl",
              primaryPoolAddress:
                typeof c.primaryPoolAddress === "string" ? c.primaryPoolAddress : undefined,
              priceUsd: Number(c.livePriceUsd ?? c.referencePrice ?? 0),
              marketCapUsd: c.marketCapUsd != null ? Number(c.marketCapUsd) : null,
              fdvUsd: null,
              liquidityUsd: Number(c.liquidityUsd ?? 0),
              volume24hUsd: Number(c.volume24hUsd ?? 0),
              priceChange1hPct: null,
              priceChange6hPct: null,
              priceChange24hPct:
                c.priceChange24hPct != null ? Number(c.priceChange24hPct) : null,
              gtScore: c.gtScore != null ? Number(c.gtScore) : null,
              lpAdjustedTop10Pct:
                c.lpAdjustedTop10Pct != null ? Number(c.lpAdjustedTop10Pct) : null,
              holderChange7dPct:
                c.holderChange7dPct != null ? Number(c.holderChange7dPct) : null,
              holderConviction:
                (c.holderConviction as DiscoverTokenRow["holderConviction"]) ?? null,
              lpNetFlowUsd: c.lpNetFlowUsd != null ? Number(c.lpNetFlowUsd) : null,
              lpRugAlert: Boolean(c.lpRugAlert),
              depthBudgetUsd: Number(c.depthBudgetUsd ?? 0),
              risk: (c.risk as DiscoverTokenRow["risk"]) ?? {
                verdict: "ADMIT",
                score: 85,
                flags: [],
              },
            }),
          );
          setTokens(mapped);
          setTokenTraces(json._xray ?? []);
          return;
        }

        const params = new URLSearchParams({ lane: targetLane });
        if (targetLane === "category" && cat?.id) params.set("category", cat.id);
        if (targetLane === "search" && q) params.set("q", q);

        const res = await fetch(`/api/cg/discover?${params.toString()}`);
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || "Discovery feed unavailable.");
        setTokens(json.tokens ?? []);
        setTokenTraces(json._xray ?? []);
      } catch (e) {
        setTokensError(e instanceof Error ? e.message : "Discovery feed unavailable.");
      } finally {
        setTokensLoading(false);
      }
    },
    [],
  );

  useEffect(() => {
    const t = setTimeout(() => void loadTokens(lane, activeCategory, appliedQuery), 0);
    return () => clearTimeout(t);
  }, [lane, activeCategory, appliedQuery, loadTokens]);

  async function handleBunchMeta(meta: MetaRow) {
    setBunchingId(meta.id);
    try {
      const res = await fetch(
        `/api/cg/discover?lane=category&category=${encodeURIComponent(meta.id)}`,
      );
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Could not bunch meta.");
      const rows: DiscoverTokenRow[] = json.tokens ?? [];
      const eligible = rows
        .filter((r) => r.risk.verdict !== "REJECT" && r.liquidityUsd >= 15_000)
        .slice(0, 12);

      if (eligible.length === 0) {
        onNotify(`No liquid Solana constituents passed authority checks in ${meta.name}.`);
        return;
      }

      const ticker =
        meta.id
          .replace(/[^a-z0-9]/gi, "")
          .slice(0, 6)
          .toUpperCase() || "META";

      onBunchTokens(
        {
          name: `${meta.name} Index`,
          ticker,
          metaTag: meta.id,
        },
        eligible.map(toDraftItem),
      );
    } catch (e) {
      onNotify(e instanceof Error ? e.message : "Failed to bunch narrative.");
    } finally {
      setBunchingId(null);
    }
  }

  function handleBunchVisible() {
    const eligible = tokens
      .filter((t) => t.risk.verdict !== "REJECT" && t.liquidityUsd >= 15_000)
      .slice(0, 12);
    if (!eligible.length) {
      onNotify("No eligible constituents in the current table pass authority and liquidity gates.");
      return;
    }
    const label =
      lane === "search" && appliedQuery
        ? `${appliedQuery.toUpperCase()} Theme`
        : lane === "category" && activeCategory
          ? activeCategory.name
          : "Breakout Solana";
    const ticker = label.replace(/[^a-z0-9]/gi, "").slice(0, 6).toUpperCase() || "BUNCH";
    onBunchTokens(
      {
        name: `${label} Basket`,
        ticker,
        metaTag: lane === "category" && activeCategory ? activeCategory.id : lane,
      },
      eligible.map(toDraftItem),
    );
  }

  function submitSearch(e: React.FormEvent) {
    e.preventDefault();
    const q = searchInput.trim();
    if (!q) return;
    setAppliedQuery(q);
    setLane("search");
  }

  const regimeScore = regimeData?.regime.score ?? null;
  const regimeTone =
    regimeScore === null
      ? "neutral"
      : regimeScore >= 55
        ? "bull"
        : regimeScore <= 40
          ? "bear"
          : "neutral";

  return (
    <div className="lab-workspace discover-workspace">
      <div className="discover-top-head">
        <div>
          <h1>
            <Chrome>Discover</Chrome> <Neon className="h1-punch">meme indexes</Neon>
          </h1>
          <p className="lab-lead">
            Zap a live Solana meme index in 1 click, or bunch a trending narrative into your own
            ticker.
          </p>
        </div>
      </div>

      {/* LIVE COINGECKO REGIME, TRENDING & NEWS CATALYST BAR */}
      {regimeData && (
        <div className="regime-strip tabular-nums" aria-label="CoinGecko live market regime">
          <div className={`regime-pill ${regimeTone}`}>
            <Gauge size={14} />
            <span>
              <strong>{regimeData.regime.sentiment}</strong>
              {regimeScore !== null ? ` (${regimeScore})` : ""}
            </span>
            {regimeData.regime.delta7d !== null && regimeData.regime.delta7d !== 0 && (
              <small>
                {regimeData.regime.delta7d > 0 ? "+" : ""}
                {regimeData.regime.delta7d} 7d
              </small>
            )}
          </div>

          {regimeData.regime.marketCapChange24hPct !== null && (
            <div className="regime-metric">
              <Activity size={13} />
              <span>Global 24h</span>
              <PctCell value={regimeData.regime.marketCapChange24hPct} />
            </div>
          )}

          {regimeData.trending.length > 0 && (
            <div className="regime-trending">
              <span className="regime-tag">Trending</span>
              {regimeData.trending.slice(0, 4).map((tc) => (
                <span key={tc.id} className="regime-coin-chip">
                  <strong>{tc.symbol.toUpperCase()}</strong>
                  {tc.priceChange24hPct !== null && (
                    <span className={tc.priceChange24hPct >= 0 ? "lab-pos" : "lab-neg"}>
                      {tc.priceChange24hPct >= 0 ? "+" : ""}
                      {tc.priceChange24hPct.toFixed(1)}%
                    </span>
                  )}
                </span>
              ))}
            </div>
          )}

          {regimeData.headlines[0] && (
            <a
              href={regimeData.headlines[0].url}
              target="_blank"
              rel="noopener noreferrer"
              className="regime-news-link"
              title={`${regimeData.headlines[0].source}: ${regimeData.headlines[0].title}`}
            >
              <Newspaper size={13} />
              <span>{regimeData.headlines[0].title}</span>
              <ExternalLink size={11} />
            </a>
          )}
        </div>
      )}

      <ApiXrayInspector
        active={xray}
        traces={regimeData?._xray ?? []}
        label="CoinGecko Regime (/global, /fear_and_greed_chart, /search/trending, /news)"
      />

      {/* SECTION 1: FULL-WIDTH AUTO-SCROLLING MEME INDEX CAROUSEL */}
      <section className="carousel-band" aria-label="Ready-to-trade meme indexes">
        <div className="carousel-band-head">
          <div>
            <h2>Ready-to-Trade Meme Indexes</h2>
            <p className="lab-sub">Live Solana vaults · hover any card to pause &amp; scroll its memes.</p>
          </div>
          <button
            type="button"
            className="lab-btn-ghost compact"
            onClick={() => setIndexAutoPaused((p) => !p)}
          >
            {indexAutoPaused ? <Play size={13} /> : <Pause size={13} />}
            {indexAutoPaused ? "Resume Scroll" : "Pause Scroll"}
          </button>
        </div>

        <AutoScrollRail
          ariaLabel="Ready-to-trade meme indexes carousel"
          paused={indexAutoPaused}
          speedPxPerSec={32}
        >
          {STARTER_MEME_INDEXES.map((pack) => {
            const liveVault = liveVaultMap[pack.symbol.toUpperCase()];
            const ret24 = liveVault?.return24hPct ?? null;
            return (
              <article key={pack.id} className="carousel-index-card">
                <div className="carousel-card-head">
                  <div className="carousel-card-id">
                    <IndexEmblem id={pack.id} accent={pack.accent} />
                    <div className="carousel-card-titles">
                      <h3>{pack.name}</h3>
                      <div className="carousel-card-sub tabular-nums">
                        <span className="meta-symbol-pill">${pack.symbol}</span>
                        <span>{pack.symbols.length} memes</span>
                        {liveVault && <span>${liveVault.navPerShareUsd.toFixed(2)}</span>}
                      </div>
                    </div>
                  </div>

                  <div className="carousel-card-right tabular-nums">
                    <span
                      className={
                        ret24 === null
                          ? "carousel-change-pill neutral"
                          : ret24 >= 0
                            ? "carousel-change-pill pos"
                            : "carousel-change-pill neg"
                      }
                    >
                      {ret24 !== null ? (
                        <>
                          {ret24 >= 0 ? <TrendingUp size={12} /> : <TrendingDown size={12} />}
                          {ret24 >= 0 ? "+" : ""}
                          {ret24.toFixed(2)}%
                        </>
                      ) : (
                        "24h Live"
                      )}
                    </span>
                    <button
                      type="button"
                      className="lab-icon-action"
                      title={`Copy Instant Zap link for $${pack.symbol}`}
                      aria-label={`Copy share link for ${pack.name}`}
                      onClick={() => {
                        const link = buildVaultSharePermalink(
                          window.location.origin,
                          pack.id,
                        );
                        void navigator.clipboard.writeText(link);
                        setCopiedStarter(pack.id);
                        onNotify(`Copied Instant Zap link for ${pack.name} ($${pack.symbol}).`);
                        setTimeout(() => setCopiedStarter(null), 2000);
                      }}
                    >
                      {copiedStarter === pack.id ? <Check size={13} /> : <Share2 size={13} />}
                    </button>
                  </div>
                </div>

                {/* Scrollable compact meme list composing this index */}
                <div className="carousel-meme-list tabular-nums" aria-label={`${pack.name} memes`}>
                  {pack.symbols.map((sym) => {
                    const coinInfo = coin24hBySymbol[sym.toUpperCase()];
                    const chg = coinInfo?.change24hPct ?? null;
                    return (
                      <div key={sym} className="carousel-meme-row">
                        <span className="carousel-meme-left">
                          {coinInfo?.imageUrl ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={coinInfo.imageUrl}
                              alt=""
                              className="carousel-meme-avatar"
                              loading="lazy"
                            />
                          ) : (
                            <span className="carousel-meme-dot">
                              {sym.replace(/^\$/, "").slice(0, 2).toUpperCase()}
                            </span>
                          )}
                          <strong>{sym}</strong>
                        </span>
                        <span
                          className={
                            chg === null
                              ? "lab-muted"
                              : chg >= 0
                                ? "lab-pos"
                                : "lab-neg"
                          }
                        >
                          {chg === null ? "Live" : `${chg >= 0 ? "+" : ""}${chg.toFixed(1)}%`}
                        </span>
                      </div>
                    );
                  })}
                </div>

                <div className="carousel-card-actions">
                  <button
                    type="button"
                    className="meta-btn-primary"
                    onClick={() => onTradeStarterSymbol(pack.id)}
                  >
                    <Zap size={14} /> Zap SOL
                  </button>
                  <button
                    type="button"
                    className="meta-btn-secondary"
                    onClick={() =>
                      pack.id === "cult20"
                        ? void onLoadCult20(true)
                        : void onLoadStarterPack(pack, true)
                    }
                  >
                    <Layers size={14} /> Customize
                  </button>
                </div>
              </article>
            );
          })}
        </AutoScrollRail>
      </section>

      {/* SECTION 2: FULL-WIDTH AUTO-SCROLLING TRENDING SOLANA NARRATIVES */}
      <section
        className={xray ? "carousel-band xray-outline" : "carousel-band"}
        aria-label="Trending Solana Narratives"
      >
        <div className="carousel-band-head wrap">
          <div>
            <h2>Trending Solana Narratives</h2>
            <p className="lab-sub">
              Live CoinGecko narrative clusters · scroll any card&apos;s memes or bunch in 1 click.
            </p>
          </div>
          <div className="carousel-controls-row">
            <div className="lab-segmented" role="group" aria-label="Sort narratives">
              {(
                [
                  ["heat", "Hottest"],
                  ["surge", "6h Surge"],
                  ["volume", "24h Vol"],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  className={metaSort === key ? "active" : ""}
                  onClick={() => setMetaSort(key)}
                >
                  {label}
                </button>
              ))}
              <button
                type="button"
                className="lab-icon-action"
                onClick={() => void loadMetas(metaSort)}
                aria-label="Refresh narratives"
                title="Refresh narratives"
              >
                <RefreshCw size={14} />
              </button>
            </div>
            <button
              type="button"
              className="lab-btn-ghost compact"
              onClick={() => setMetaAutoPaused((p) => !p)}
            >
              {metaAutoPaused ? <Play size={13} /> : <Pause size={13} />}
              {metaAutoPaused ? "Resume" : "Pause"}
            </button>
          </div>
        </div>

        <ApiXrayInspector
          active={xray}
          traces={metaTraces}
          label="Meta Radar (/onchain/categories + /pools)"
        />

        {metaError ? (
          <div className="lab-error" role="alert">
            <span>{metaError}</span>
            <button type="button" onClick={() => void loadMetas(metaSort)}>
              Retry
            </button>
          </div>
        ) : metaLoading ? (
          <div className="carousel-skeleton-row" aria-busy="true">
            {Array.from({ length: 4 }).map((_, i) => (
              <div className="carousel-index-card skeleton-card" key={i} />
            ))}
          </div>
        ) : (
          <AutoScrollRail
            ariaLabel="Trending Solana narratives carousel"
            paused={metaAutoPaused}
            speedPxPerSec={28}
          >
            {metas.slice(0, 10).map((m) => {
              const chg24 = m.avgPriceChange24hPct ?? m.h24VolChangePct;
              const composingMemes = m.topTokens ?? [];
              return (
                <article className="carousel-index-card narrative-card" key={m.id}>
                  <div className="carousel-card-head">
                    <div className="carousel-card-id">
                      <NarrativeEmblem id={m.id} name={m.name} />
                      <div className="carousel-card-titles">
                        <h3>{m.name}</h3>
                        <div className="carousel-card-sub tabular-nums">
                          <span>{formatCompactUsd(m.h24VolumeUsd)} vol</span>
                          <span>·</span>
                          <span>{m.liquidityGrade}</span>
                        </div>
                      </div>
                    </div>

                    <span
                      className={
                        chg24 >= 0 ? "carousel-change-pill pos" : "carousel-change-pill neg"
                      }
                    >
                      {chg24 >= 0 ? <TrendingUp size={12} /> : <TrendingDown size={12} />}
                      {chg24 >= 0 ? "+" : ""}
                      {chg24.toFixed(1)}%
                    </span>
                  </div>

                  <div className="carousel-meme-list tabular-nums" aria-label={`${m.name} memes`}>
                    {composingMemes.length > 0 ? (
                      composingMemes.map((tok) => (
                        <div key={tok.mint} className="carousel-meme-row">
                          <span className="carousel-meme-left">
                            {tok.imageUrl ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img
                                src={tok.imageUrl}
                                alt=""
                                className="carousel-meme-avatar"
                                loading="lazy"
                              />
                            ) : (
                              <span className="carousel-meme-dot">
                                {tok.symbol.replace(/^\$/, "").slice(0, 2).toUpperCase()}
                              </span>
                            )}
                            <strong>{tok.symbol}</strong>
                          </span>
                          <span
                            className={
                              tok.priceChange24hPct === null
                                ? "lab-muted"
                                : tok.priceChange24hPct >= 0
                                  ? "lab-pos"
                                  : "lab-neg"
                            }
                          >
                            {tok.priceChange24hPct === null
                              ? "Live"
                              : `${tok.priceChange24hPct >= 0 ? "+" : ""}${tok.priceChange24hPct.toFixed(1)}%`}
                          </span>
                        </div>
                      ))
                    ) : (
                      <div className="carousel-meme-empty">
                        <span>6h Vol Surge: {m.h6VolChangePct >= 0 ? "+" : ""}{m.h6VolChangePct.toFixed(0)}%</span>
                        <span>Liquidity: {formatCompactUsd(m.reserveUsd)}</span>
                      </div>
                    )}
                  </div>

                  <div className="carousel-card-actions">
                    <button
                      type="button"
                      className="meta-btn-primary"
                      disabled={bunchingId === m.id}
                      onClick={() => void handleBunchMeta(m)}
                    >
                      <Layers size={14} />
                      {bunchingId === m.id ? "Screening…" : "1-Click Bunch"}
                    </button>
                    <button
                      type="button"
                      className="meta-btn-secondary"
                      onClick={() => {
                        setActiveCategory({ id: m.id, name: m.name });
                        setLane("category");
                      }}
                    >
                      Inspect
                    </button>
                  </div>
                </article>
              );
            })}
          </AutoScrollRail>
        )}
      </section>

      {/* SECTION 3: LIVE SOLANA TOKEN SCREENER WITH HOLDER CONVICTION & LP RUG DETECTOR */}
      <section
        className={xray ? "lab-section xray-outline" : "lab-section"}
        aria-label="Solana Token Discovery Screener"
      >
        <div className="lab-section-bar wrap">
          <div className="lab-segmented" role="tablist" aria-label="Discovery feeds">
            {(
              [
                ["megafilter", "Breakout Runners"],
                ["trending", "Trending"],
                ["new", "New Launches"],
                ["cult20", "CULT20 Coins"],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={lane === key}
                className={lane === key ? "active" : ""}
                onClick={() => {
                  setLane(key);
                  setActiveCategory(null);
                }}
              >
                {label}
              </button>
            ))}
            {lane === "category" && activeCategory && (
              <button type="button" className="active" role="tab" aria-selected={true}>
                {activeCategory.name}
              </button>
            )}
          </div>

          <form className="lab-search-form" onSubmit={submitSearch}>
            <div className="lab-search-box">
              <Search size={15} />
              <input
                type="search"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Search theme or ticker (cat, ai, dog)…"
                aria-label="Search Solana theme or token"
              />
            </div>
            <button type="submit" className="meta-btn-secondary">
              Search
            </button>
            <button
              type="button"
              className="meta-btn-primary"
              onClick={handleBunchVisible}
              disabled={tokensLoading || tokens.length === 0}
            >
              <Layers size={14} /> Bunch Top Coins
            </button>
          </form>
        </div>

        <ApiXrayInspector
          active={xray}
          traces={tokenTraces}
          label={`Solana Discovery (${lane} + Holders Chart + LP Events)`}
        />

        {tokensError ? (
          <div className="lab-error" role="alert">
            <span>{tokensError}</span>
            <button
              type="button"
              onClick={() => void loadTokens(lane, activeCategory, appliedQuery)}
            >
              Retry
            </button>
          </div>
        ) : tokensLoading ? (
          <div className="lab-table-skeleton" aria-busy="true">
            {Array.from({ length: 6 }).map((_, i) => (
              <div className="skeleton-row" key={i} />
            ))}
          </div>
        ) : tokens.length === 0 ? (
          <div className="lab-empty">
            <p>
              No liquid Solana pools matched that filter. Try another theme keyword or switch back
              to Breakout Runners.
            </p>
          </div>
        ) : (
          <div className="lab-table-wrap">
            <table className="lab-table tabular-nums">
              <thead>
                <tr>
                  <th>Token</th>
                  <th className="num">Price</th>
                  <th className="num">24h</th>
                  <th className="num">7d Holders</th>
                  <th className="num">Liquidity</th>
                  <th>Safety &amp; LP</th>
                  <th className="num">Add</th>
                </tr>
              </thead>
              <tbody>
                {tokens.map((t) => {
                  const inTray = selectedMints.has(t.mint);
                  const trayFull = !inTray && draft.items.length >= MAX_BASKET_CONSTITUENTS;

                  return (
                    <tr key={t.mint} className={inTray ? "row-selected" : ""}>
                      <td>
                        <div className="tok-cell">
                          <span className="tok-avatar">
                            {t.imageUrl ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img
                                src={t.imageUrl}
                                alt=""
                                loading="lazy"
                                referrerPolicy="no-referrer"
                              />
                            ) : (
                              t.symbol.slice(0, 2).toUpperCase()
                            )}
                          </span>
                          <div>
                            <div className="tok-sym-row">
                              <strong>{t.symbol}</strong>
                              <a
                                href={`https://www.geckoterminal.com/solana/tokens/${t.mint}?utm_source=ajeymarkets&utm_medium=referral`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="tok-ext"
                                aria-label={`View ${t.symbol} on GeckoTerminal`}
                                title="View on GeckoTerminal"
                              >
                                <ExternalLink size={12} />
                              </a>
                            </div>
                            <span className="tok-name">{t.name}</span>
                          </div>
                        </div>
                      </td>
                      <td className="num">{formatTokenPrice(t.priceUsd)}</td>
                      <td className="num">
                        <PctCell value={t.priceChange24hPct ?? t.priceChange6hPct} />
                      </td>
                      <td className="num">
                        {t.holderChange7dPct !== null && t.holderChange7dPct !== undefined ? (
                          <span
                            className={
                              t.holderConviction === "GROWING"
                                ? "holder-pill growing"
                                : t.holderConviction === "BLEEDING"
                                  ? "holder-pill bleeding"
                                  : "holder-pill steady"
                            }
                            title="7-day CoinGecko holder count change"
                          >
                            <Users size={11} />
                            {t.holderChange7dPct >= 0 ? "+" : ""}
                            {t.holderChange7dPct.toFixed(1)}%
                          </span>
                        ) : (
                          <span className="lab-muted">—</span>
                        )}
                      </td>
                      <td className="num">{formatCompactUsd(t.liquidityUsd)}</td>
                      <td>
                        <div className="safety-badges-cell">
                          <span
                            className={`verdict-pill ${t.risk.verdict.toLowerCase()}`}
                            title={
                              t.risk.flags.length
                                ? t.risk.flags.join(" · ")
                                : "Passed revoked mint & freeze authority checks"
                            }
                          >
                            {t.risk.verdict === "ADMIT" ? (
                              <ShieldCheck size={12} />
                            ) : (
                              <ShieldAlert size={12} />
                            )}
                            {t.risk.verdict === "ADMIT" ? "SAFE" : t.risk.verdict}
                          </span>
                          {t.lpRugAlert && (
                            <span
                              className="verdict-pill reject"
                              title={`CoinGecko LP Events detected heavy LP removal (${formatCompactUsd(t.lpNetFlowUsd)})`}
                            >
                              <AlertTriangle size={11} /> LP PULL
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="num">
                        <button
                          type="button"
                          className={inTray ? "add-btn added" : "add-btn"}
                          disabled={trayFull || t.risk.verdict === "REJECT"}
                          onClick={() => onToggleToken(toDraftItem(t))}
                        >
                          {inTray ? (
                            <>
                              <Check size={13} /> Added
                            </>
                          ) : (
                            <>
                              <Plus size={13} /> Add
                            </>
                          )}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        <CoinGeckoAttribution mode="both" />
      </section>
    </div>
  );
}
