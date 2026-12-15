"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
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
  LayoutGrid,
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
  Sparkles,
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
  computeCoverflowOffset,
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

/**
 * Luminous curved orbital semi-ring that frames the coverflow carousels
 * and creates the signature glowing lens around Breakout Runners.
 */
function GlowSemiRing({
  curve,
  tone = "pink-cyan",
}: {
  curve: "dome" | "cradle";
  tone?: "pink-cyan" | "cyan-violet";
}) {
  const rawId = useId();
  const safeId = rawId.replace(/[^a-zA-Z0-9_-]/g, "");
  const strokeGradId = `semiring-stroke-${safeId}`;
  const coreGradId = `semiring-core-${safeId}`;
  const glowFillId = `semiring-fill-${safeId}`;
  const filterId = `semiring-blur-${safeId}`;

  const arcPath =
    curve === "dome"
      ? "M 48 86 Q 600 -10 1152 86"
      : "M 48 14 Q 600 110 1152 14";

  const auraPath =
    curve === "dome"
      ? "M 92 92 Q 600 0 1108 92"
      : "M 92 8 Q 600 100 1108 8";

  const stops =
    tone === "pink-cyan"
      ? {
          edge: "#ff2e88",
          mid: "#00e5ff",
          core: "#eefcff",
          bloom: "#ff2e88",
        }
      : {
          edge: "#a855f7",
          mid: "#00e5ff",
          core: "#eefcff",
          bloom: "#00e5ff",
        };

  return (
    <div className={`glow-semiring ${curve} ${tone}`} aria-hidden="true">
      <svg
        viewBox="0 0 1200 100"
        preserveAspectRatio="none"
        className="glow-semiring-svg"
        focusable="false"
      >
        <defs>
          <linearGradient id={strokeGradId} x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor={stops.edge} stopOpacity="0" />
            <stop offset="18%" stopColor={stops.edge} stopOpacity="0.65" />
            <stop offset="50%" stopColor={stops.mid} stopOpacity="0.98" />
            <stop offset="82%" stopColor={stops.edge} stopOpacity="0.65" />
            <stop offset="100%" stopColor={stops.edge} stopOpacity="0" />
          </linearGradient>
          <linearGradient id={coreGradId} x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor={stops.core} stopOpacity="0" />
            <stop offset="28%" stopColor={stops.mid} stopOpacity="0.55" />
            <stop offset="50%" stopColor={stops.core} stopOpacity="0.95" />
            <stop offset="72%" stopColor={stops.mid} stopOpacity="0.55" />
            <stop offset="100%" stopColor={stops.core} stopOpacity="0" />
          </linearGradient>
          <radialGradient id={glowFillId} cx="50%" cy={curve === "dome" ? "38%" : "62%"} r="48%">
            <stop offset="0%" stopColor={stops.mid} stopOpacity="0.24" />
            <stop offset="52%" stopColor={stops.bloom} stopOpacity="0.1" />
            <stop offset="100%" stopColor={stops.bloom} stopOpacity="0" />
          </radialGradient>
          <filter id={filterId} x="-10%" y="-80%" width="120%" height="260%">
            <feGaussianBlur stdDeviation="7.5" />
          </filter>
        </defs>

        {/* Atmospheric bloom hugging the arc */}
        <ellipse
          cx="600"
          cy={curve === "dome" ? "44" : "56"}
          rx="480"
          ry="34"
          fill={`url(#${glowFillId})`}
        />

        {/* Wide diffused neon halo */}
        <path
          d={auraPath}
          fill="none"
          stroke={`url(#${strokeGradId})`}
          strokeWidth="13"
          strokeLinecap="round"
          filter={`url(#${filterId})`}
          opacity="0.72"
        />

        {/* Mid neon rim */}
        <path
          d={arcPath}
          fill="none"
          stroke={`url(#${strokeGradId})`}
          strokeWidth="3.2"
          strokeLinecap="round"
          opacity="0.95"
        />

        {/* Crisp incandescent center filament */}
        <path
          d={arcPath}
          fill="none"
          stroke={`url(#${coreGradId})`}
          strokeWidth="1.4"
          strokeLinecap="round"
        />
      </svg>
    </div>
  );
}

/**
 * Spotlight 3D Focus Coverflow Carousel:
 * One center card in sharp full-size focus, flanked by smaller out-of-focus cards on left & right.
 * Clicking any side card rotates it smoothly into center focus.
 */
function FocusCoverflow<T>({
  items,
  getKey,
  getLabel,
  ariaLabel,
  variant,
  paused,
  autoIntervalMs = 4800,
  resetKey,
  renderCard,
}: {
  items: T[];
  getKey: (item: T) => string;
  getLabel: (item: T) => string;
  ariaLabel: string;
  variant: "index" | "runner" | "narrative";
  paused: boolean;
  autoIntervalMs?: number;
  resetKey?: string;
  renderCard: (item: T, isFocused: boolean) => React.ReactNode;
}) {
  const [state, setState] = useState<{ key: string | undefined; index: number }>({
    key: resetKey,
    index: 0,
  });
  const hoveringRef = useRef(false);
  const swipeStartRef = useRef<{ x: number; y: number } | null>(null);

  const rawIndex = state.key === resetKey ? state.index : 0;
  const count = items.length;
  const activeIndex = count > 0 ? ((rawIndex % count) + count) % count : 0;

  const setActiveIndex = useCallback(
    (next: number | ((prev: number) => number)) => {
      setState((prev) => {
        const base = prev.key === resetKey ? prev.index : 0;
        const resolved = typeof next === "function" ? next(base) : next;
        return { key: resetKey, index: resolved };
      });
    },
    [resetKey],
  );

  const stepBy = useCallback(
    (delta: number) => {
      if (count <= 1) return;
      setActiveIndex((prev) => (prev + delta + count) % count);
    },
    [count, setActiveIndex],
  );

  useEffect(() => {
    if (paused || count <= 1) return;
    if (
      typeof window !== "undefined" &&
      window.matchMedia &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      return;
    }
    const id = window.setInterval(() => {
      if (!hoveringRef.current) {
        setActiveIndex((prev) => (prev + 1) % count);
      }
    }, autoIntervalMs);
    return () => window.clearInterval(id);
  }, [paused, count, autoIntervalMs, setActiveIndex]);

  function handlePointerDown(e: React.PointerEvent<HTMLDivElement>) {
    const target = e.target as HTMLElement | null;
    if (target?.closest("button, a, input, .carousel-meme-list")) {
      swipeStartRef.current = null;
      return;
    }
    swipeStartRef.current = { x: e.clientX, y: e.clientY };
  }

  function handlePointerUp(e: React.PointerEvent<HTMLDivElement>) {
    const start = swipeStartRef.current;
    swipeStartRef.current = null;
    if (!start) return;
    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;
    if (Math.abs(dx) > 46 && Math.abs(dx) > Math.abs(dy) * 1.2) {
      stepBy(dx < 0 ? 1 : -1);
    }
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLDivElement>) {
    const target = e.target as HTMLElement | null;
    if (target?.closest("input, textarea")) return;
    if (e.key === "ArrowLeft") {
      e.preventDefault();
      stepBy(-1);
    } else if (e.key === "ArrowRight") {
      e.preventDefault();
      stepBy(1);
    }
  }

  return (
    <div
      className={`full-carousel-frame coverflow-shell variant-${variant}`}
      role="region"
      aria-roledescription="carousel"
      aria-label={ariaLabel}
      tabIndex={0}
      onKeyDown={handleKeyDown}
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
      onPointerDown={handlePointerDown}
      onPointerUp={handlePointerUp}
    >
      {count > 1 && (
        <button
          type="button"
          className="carousel-arrow left"
          onClick={() => stepBy(-1)}
          aria-label={`Previous ${ariaLabel}`}
        >
          <ChevronLeft size={19} />
        </button>
      )}

      <div className="coverflow-stage">
        {items.map((item, idx) => {
          const offset = computeCoverflowOffset(idx, activeIndex, count);
          const absOffset = Math.abs(offset);
          const isFocused = offset === 0;
          const slotClass =
            offset === 0
              ? "slot-center"
              : offset === -1
                ? "slot-left"
                : offset === 1
                  ? "slot-right"
                  : offset === -2
                    ? "slot-far-left"
                    : offset === 2
                      ? "slot-far-right"
                      : offset < 0
                        ? "slot-hidden-left"
                        : "slot-hidden-right";

          return (
            <div
              key={getKey(item)}
              className={`coverflow-slot ${slotClass}`}
              aria-hidden={absOffset > 2 ? true : undefined}
              onClickCapture={(e) => {
                if (!isFocused) {
                  e.preventDefault();
                  e.stopPropagation();
                  setActiveIndex(idx);
                }
              }}
            >
              {renderCard(item, isFocused)}
              {!isFocused && absOffset <= 2 && (
                <button
                  type="button"
                  className="coverflow-focus-overlay"
                  aria-label={`Focus ${getLabel(item)}`}
                  tabIndex={absOffset === 1 ? 0 : -1}
                  onClick={() => setActiveIndex(idx)}
                />
              )}
            </div>
          );
        })}
      </div>

      {count > 1 && (
        <button
          type="button"
          className="carousel-arrow right"
          onClick={() => stepBy(1)}
          aria-label={`Next ${ariaLabel}`}
        >
          <ChevronRight size={19} />
        </button>
      )}

      {count > 1 && (
        <div className="coverflow-dots" role="tablist" aria-label={`${ariaLabel} slides`}>
          {count <= 10 ? (
            items.map((item, idx) => (
              <button
                key={getKey(item)}
                type="button"
                role="tab"
                aria-selected={idx === activeIndex}
                aria-label={`Show ${getLabel(item)}`}
                className={idx === activeIndex ? "coverflow-dot active" : "coverflow-dot"}
                onClick={() => setActiveIndex(idx)}
              />
            ))
          ) : (
            <span className="coverflow-counter tabular-nums">
              {activeIndex + 1} / {count}
            </span>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * Logo-first Breakout Runner Meme Card:
 * Highlights the token logo at center stage with all CoinGecko live telemetry
 * (price, 24h %, liquidity, 7d holder conviction, 24h vol, safety & LP rug alerts)
 * and the instant + Add to Basket quick-action button.
 */
function RunnerMemeCard({
  token,
  inTray,
  trayFull,
  isFocused,
  onToggle,
}: {
  token: DiscoverTokenRow;
  inTray: boolean;
  trayFull: boolean;
  isFocused: boolean;
  onToggle: () => void;
}) {
  const [imgBroken, setImgBroken] = useState(false);
  const chg24 = token.priceChange24hPct ?? token.priceChange6hPct ?? null;
  const mood =
    chg24 === null ? "neutral" : chg24 >= 0 ? "pos" : "neg";
  const showImg = Boolean(token.imageUrl) && !imgBroken;
  const blocked = token.risk.verdict === "REJECT";

  return (
    <article
      className={[
        "runner-meme-card",
        isFocused ? "is-focused" : "",
        inTray ? "is-in-basket" : "",
        `mood-${mood}`,
      ]
        .filter(Boolean)
        .join(" ")}
    >
      {/* Top corner badges: Safety + LP Pull alert on left, 24h % on right */}
      <div className="runner-card-top tabular-nums">
        <div className="runner-top-badges">
          <span
            className={`verdict-pill ${token.risk.verdict.toLowerCase()}`}
            title={
              token.risk.flags.length
                ? token.risk.flags.join(" · ")
                : "Passed revoked mint & freeze authority checks"
            }
          >
            {token.risk.verdict === "ADMIT" ? (
              <ShieldCheck size={11} />
            ) : (
              <ShieldAlert size={11} />
            )}
            {token.risk.verdict === "ADMIT" ? "SAFE" : token.risk.verdict}
          </span>
          {token.lpRugAlert && (
            <span
              className="verdict-pill reject"
              title={`CoinGecko LP Events detected heavy LP removal (${formatCompactUsd(token.lpNetFlowUsd)})`}
            >
              <AlertTriangle size={11} /> LP PULL
            </span>
          )}
        </div>

        <span className={`carousel-change-pill ${mood}`}>
          {chg24 !== null ? (
            <>
              {chg24 >= 0 ? <TrendingUp size={11} /> : <TrendingDown size={11} />}
              {chg24 >= 0 ? "+" : ""}
              {chg24.toFixed(1)}%
            </>
          ) : (
            "Live"
          )}
        </span>
      </div>

      {/* HERO CENTERPIECE: Meme Token Logo + Name */}
      <div className="runner-hero-center">
        <div className={`runner-logo-halo ${mood}`}>
          <div className="runner-logo-frame">
            {showImg ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={token.imageUrl!}
                alt={token.symbol}
                loading="lazy"
                referrerPolicy="no-referrer"
                onError={() => setImgBroken(true)}
              />
            ) : (
              <span className="runner-logo-monogram">
                {token.symbol.replace(/^\$/, "").slice(0, 3).toUpperCase()}
              </span>
            )}
          </div>
        </div>

        <div className="runner-hero-identity">
          <div className="runner-symbol-line">
            <h3>${token.symbol.replace(/^\$/, "")}</h3>
            <a
              href={`https://www.geckoterminal.com/solana/tokens/${token.mint}?utm_source=ajeymarkets&utm_medium=referral`}
              target="_blank"
              rel="noopener noreferrer"
              className="tok-ext"
              aria-label={`View ${token.symbol} on GeckoTerminal`}
              title="Open on GeckoTerminal"
            >
              <ExternalLink size={12} />
            </a>
          </div>
          <p className="runner-token-name">{token.name}</p>
        </div>
      </div>

      {/* Embedded Live CoinGecko Data Grid (replaces dense table columns) */}
      <div className="runner-metrics-grid tabular-nums">
        <div className="runner-metric-cell">
          <span>Price</span>
          <strong>{formatTokenPrice(token.priceUsd)}</strong>
        </div>
        <div className="runner-metric-cell">
          <span>Liquidity</span>
          <strong>{formatCompactUsd(token.liquidityUsd)}</strong>
        </div>
        <div className="runner-metric-cell">
          <span>7d Holders</span>
          {token.holderChange7dPct !== null && token.holderChange7dPct !== undefined ? (
            <strong
              className={
                token.holderConviction === "GROWING"
                  ? "lab-pos runner-holder-val"
                  : token.holderConviction === "BLEEDING"
                    ? "lab-neg runner-holder-val"
                    : "runner-holder-val"
              }
              title="7-day CoinGecko holder count change"
            >
              <Users size={11} />
              {token.holderChange7dPct >= 0 ? "+" : ""}
              {token.holderChange7dPct.toFixed(1)}%
            </strong>
          ) : (
            <strong className="lab-muted">—</strong>
          )}
        </div>
        <div className="runner-metric-cell">
          <span>24h Vol</span>
          <strong>{formatCompactUsd(token.volume24hUsd)}</strong>
        </div>
      </div>

      {/* Quick Action CTA */}
      <button
        type="button"
        className={inTray ? "runner-add-cta added" : "runner-add-cta"}
        disabled={trayFull || blocked}
        onClick={onToggle}
      >
        {inTray ? (
          <>
            <Check size={14} /> In Basket
          </>
        ) : blocked ? (
          <>
            <ShieldAlert size={14} /> Flagged
          </>
        ) : trayFull ? (
          "Basket Full (20/20)"
        ) : (
          <>
            <Plus size={14} /> Add to Basket
          </>
        )}
      </button>
    </article>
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
  const [runnerAutoPaused, setRunnerAutoPaused] = useState(false);
  const [metaAutoPaused, setMetaAutoPaused] = useState(false);
  const [runnerViewMode, setRunnerViewMode] = useState<"focus" | "grid">("focus");

  const runnersSectionRef = useRef<HTMLElement | null>(null);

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
      onNotify("No eligible constituents in the current feed pass authority and liquidity gates.");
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

  function handleInspectNarrative(meta: MetaRow) {
    setActiveCategory({ id: meta.id, name: meta.name });
    setLane("category");
    runnersSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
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

  const narrativeItems = useMemo(() => metas.slice(0, 10), [metas]);
  const runnerResetKey = `${lane}|${activeCategory?.id ?? ""}|${appliedQuery}`;

  return (
    <div className="lab-workspace discover-workspace">
      <div className="discover-top-head">
        <div>
          <h1>
            <Chrome>Discover</Chrome> <Neon className="h1-punch">meme indexes</Neon>
          </h1>
          <p className="lab-lead">
            Focus any live Solana index to Zap SOL in 1 click, spot breakout runners, or bunch a
            trending narrative into your own ticker.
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

      {/* ====================================================================
          SECTION 1: READY-TO-TRADE MEME INDEXES — 3D FOCUS COVERFLOW CAROUSEL
         ==================================================================== */}
      <section className="carousel-band coverflow-band" aria-label="Ready-to-trade meme indexes">
        <div className="carousel-band-head">
          <div>
            <h2>Ready-to-Trade Meme Indexes</h2>
            <p className="lab-sub">
              Click any side card to bring it into focus · scroll the center card&apos;s memes or Zap
              SOL directly.
            </p>
          </div>
          <button
            type="button"
            className="lab-btn-ghost compact"
            onClick={() => setIndexAutoPaused((p) => !p)}
          >
            {indexAutoPaused ? <Play size={13} /> : <Pause size={13} />}
            {indexAutoPaused ? "Resume Auto" : "Pause Auto"}
          </button>
        </div>

        <FocusCoverflow
          items={STARTER_MEME_INDEXES}
          getKey={(p) => p.id}
          getLabel={(p) => p.name}
          ariaLabel="Ready-to-trade meme indexes"
          variant="index"
          paused={indexAutoPaused}
          autoIntervalMs={4800}
          renderCard={(pack, isFocused) => {
            const liveVault = liveVaultMap[pack.symbol.toUpperCase()];
            const ret24 = liveVault?.return24hPct ?? null;
            return (
              <article
                className={
                  isFocused
                    ? "carousel-index-card coverflow-card is-focused"
                    : "carousel-index-card coverflow-card"
                }
              >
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
                        const link = buildVaultSharePermalink(window.location.origin, pack.id);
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
          }}
        />
      </section>

      {/* ====================================================================
          UPPER GLOWY SEMI-RING + SECTION 2: BREAKOUT RUNNERS (LOGO-FIRST POD)
          Positioned between Ready-to-Trade Indexes and Trending Narratives
         ==================================================================== */}
      <section
        ref={runnersSectionRef}
        className={xray ? "runners-orbital-section xray-outline" : "runners-orbital-section"}
        aria-label="Breakout Runners Solana Token Showcase"
      >
        {/* Upper Glowy Semi-Ring: stage base for Ready-to-Trade + luminous arch over Breakout Runners */}
        <GlowSemiRing curve="dome" tone="pink-cyan" />

        <div className="runners-orbital-head">
          <div className="runners-title-center">
            <h2>Breakout Runners</h2>
            <p className="lab-sub">
              Live Solana tokens screened for revoked authorities, 7d holder conviction &amp; LP
              safety — tap any meme to add straight to your basket.
            </p>
          </div>

          <div className="runners-toolbar">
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
                  placeholder="Search meme or theme…"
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
                <Layers size={14} /> Bunch Top
              </button>
            </form>

            <div className="runners-view-controls">
              <div className="lab-segmented compact" role="group" aria-label="Runner layout">
                <button
                  type="button"
                  className={runnerViewMode === "focus" ? "active" : ""}
                  onClick={() => setRunnerViewMode("focus")}
                >
                  <Sparkles size={13} /> Focus
                </button>
                <button
                  type="button"
                  className={runnerViewMode === "grid" ? "active" : ""}
                  onClick={() => setRunnerViewMode("grid")}
                >
                  <LayoutGrid size={13} /> All ({tokens.length})
                </button>
              </div>
              {runnerViewMode === "focus" && (
                <button
                  type="button"
                  className="lab-btn-ghost compact"
                  onClick={() => setRunnerAutoPaused((p) => !p)}
                  title={runnerAutoPaused ? "Resume auto focus" : "Pause auto focus"}
                >
                  {runnerAutoPaused ? <Play size={13} /> : <Pause size={13} />}
                  {runnerAutoPaused ? "Resume" : "Pause"}
                </button>
              )}
            </div>
          </div>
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
          <div className="coverflow-skeleton-trio runner-skel" aria-busy="true">
            <div className="skeleton-card side" />
            <div className="skeleton-card center" />
            <div className="skeleton-card side" />
          </div>
        ) : tokens.length === 0 ? (
          <div className="lab-empty">
            <p>
              No liquid Solana pools matched that filter. Try another theme keyword or switch back
              to Breakout Runners.
            </p>
          </div>
        ) : runnerViewMode === "focus" ? (
          <FocusCoverflow
            items={tokens}
            getKey={(t) => t.mint}
            getLabel={(t) => `$${t.symbol}`}
            ariaLabel="Breakout runners memes"
            variant="runner"
            paused={runnerAutoPaused}
            autoIntervalMs={4400}
            resetKey={runnerResetKey}
            renderCard={(t, isFocused) => {
              const inTray = selectedMints.has(t.mint);
              const trayFull = !inTray && draft.items.length >= MAX_BASKET_CONSTITUENTS;
              return (
                <RunnerMemeCard
                  token={t}
                  inTray={inTray}
                  trayFull={trayFull}
                  isFocused={isFocused}
                  onToggle={() => onToggleToken(toDraftItem(t))}
                />
              );
            }}
          />
        ) : (
          <div className="runners-card-grid">
            {tokens.map((t) => {
              const inTray = selectedMints.has(t.mint);
              const trayFull = !inTray && draft.items.length >= MAX_BASKET_CONSTITUENTS;
              return (
                <RunnerMemeCard
                  key={t.mint}
                  token={t}
                  inTray={inTray}
                  trayFull={trayFull}
                  isFocused={true}
                  onToggle={() => onToggleToken(toDraftItem(t))}
                />
              );
            })}
          </div>
        )}

        {/* Lower Glowy Semi-Ring cradling the bottom of Breakout Runners */}
        <GlowSemiRing curve="cradle" tone="pink-cyan" />
      </section>

      {/* ====================================================================
          SECTION 3: TRENDING SOLANA NARRATIVES — 3D FOCUS COVERFLOW CAROUSEL
         ==================================================================== */}
      <section
        className={xray ? "carousel-band coverflow-band xray-outline" : "carousel-band coverflow-band"}
        aria-label="Trending Solana Narratives"
      >
        <div className="carousel-band-head wrap">
          <div>
            <h2>Trending Solana Narratives</h2>
            <p className="lab-sub">
              Live CoinGecko narrative clusters · focus any card to scroll its Solana memes or bunch
              in 1 click.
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
              {metaAutoPaused ? "Resume Auto" : "Pause Auto"}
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
          <div className="coverflow-skeleton-trio" aria-busy="true">
            <div className="skeleton-card side" />
            <div className="skeleton-card center tall" />
            <div className="skeleton-card side" />
          </div>
        ) : narrativeItems.length === 0 ? (
          <div className="lab-empty">
            <p>No active Solana narrative clusters right now. Refresh in a moment.</p>
          </div>
        ) : (
          <FocusCoverflow
            items={narrativeItems}
            getKey={(m) => m.id}
            getLabel={(m) => m.name}
            ariaLabel="Trending Solana narratives"
            variant="narrative"
            paused={metaAutoPaused}
            autoIntervalMs={5200}
            resetKey={metaSort}
            renderCard={(m, isFocused) => {
              const chg24 = m.avgPriceChange24hPct ?? m.h24VolChangePct;
              const composingMemes = m.topTokens ?? [];
              return (
                <article
                  className={
                    isFocused
                      ? "carousel-index-card narrative-card coverflow-card is-focused"
                      : "carousel-index-card narrative-card coverflow-card"
                  }
                >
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

                  <div
                    className="carousel-meme-list narrative-meme-list tabular-nums"
                    aria-label={`${m.name} memes`}
                  >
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
                        <span>
                          6h Vol Surge: {m.h6VolChangePct >= 0 ? "+" : ""}
                          {m.h6VolChangePct.toFixed(0)}%
                        </span>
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
                      onClick={() => handleInspectNarrative(m)}
                    >
                      Inspect
                    </button>
                  </div>
                </article>
              );
            }}
          />
        )}

        {/* Luminous Semi-Ring Base under Trending Solana Narratives */}
        <GlowSemiRing curve="cradle" tone="cyan-violet" />
      </section>

      <div className="discover-attribution-foot">
        <CoinGeckoAttribution mode="both" />
      </div>
    </div>
  );
}
